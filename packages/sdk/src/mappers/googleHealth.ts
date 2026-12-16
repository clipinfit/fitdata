import { z } from "zod";
import type { WireRecord } from "../schema.js";
import {
  intervalFromMs,
  isoFromMs,
  nonNegative,
  noOutput,
  optionalNumber,
  parseTimestamp,
  requireWindow,
  type StageInterval,
  sleepStages,
} from "./providerShared.js";
import {
  type MappingContext,
  mapBatch,
  metricList,
  sportCode,
} from "./shared.js";

// Google Health API v4 data points
// (`/v4/users/me/dataTypes/{dataType}/dataPoints`). Pass each data point with
// the data type it was listed under: `{ dataType: "heart-rate", dataPoint }`.
// This is the cloud API. Android Health Connect records use mapHealthConnect.

const PROVIDER = "google-health";

const intervalShape = z
  .looseObject({
    startTime: z.string().optional(),
    endTime: z.string().optional(),
  })
  .optional();

const dataPointSchema = z.looseObject({
  name: z.string().optional(),
  id: z.string().optional(),
  interval: intervalShape,
  instantTime: z.string().optional(),
  dataSource: z
    .looseObject({
      application: z
        .looseObject({
          packageName: z.string().optional(),
          name: z.string().optional(),
        })
        .optional(),
      device: z
        .looseObject({
          model: z.string().optional(),
          manufacturer: z.string().optional(),
          type: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  exercise: z
    .looseObject({
      exerciseType: z.string().optional(),
      title: z.string().optional(),
      activeDuration: z.string().optional(),
      metricsSummary: z
        .looseObject({
          distanceMeters: nonNegative,
          calories: nonNegative,
          activeCalories: nonNegative,
          averageHeartRate: nonNegative,
          maxHeartRate: nonNegative,
          minHeartRate: nonNegative,
          steps: nonNegative,
          elevationGainMeters: nonNegative,
        })
        .optional(),
    })
    .optional(),
  sleep: z
    .looseObject({
      metadata: z.looseObject({ nap: z.boolean().optional() }).optional(),
      summary: z
        .looseObject({
          minutesAsleep: nonNegative,
          minutesAwake: nonNegative,
          minutesInBed: nonNegative,
          efficiency: nonNegative,
          deepMinutes: nonNegative,
          lightMinutes: nonNegative,
          remMinutes: nonNegative,
        })
        .optional(),
      stages: z
        .array(
          z.looseObject({
            stage: z.string().optional(),
            interval: intervalShape,
          }),
        )
        .max(10_000)
        .optional(),
    })
    .optional(),
  steps: z.looseObject({ count: nonNegative }).optional(),
  heartRate: z.looseObject({ beatsPerMinute: nonNegative }).optional(),
  restingHeartRate: z.looseObject({ beatsPerMinute: nonNegative }).optional(),
  heartRateVariability: z
    .looseObject({
      rootMeanSquareOfSuccessiveDifferencesMilliseconds: nonNegative,
      rmssd: nonNegative,
    })
    .optional(),
  oxygenSaturation: z.looseObject({ percentage: nonNegative }).optional(),
  respiratoryRate: z.looseObject({ breathsPerMinute: nonNegative }).optional(),
  activeCaloriesBurned: z
    .looseObject({ kcal: nonNegative, calories: nonNegative })
    .optional(),
  basalCaloriesBurned: z
    .looseObject({ kcal: nonNegative, calories: nonNegative })
    .optional(),
  skinTemperature: z
    .looseObject({ deltaCelsius: optionalNumber, celsius: optionalNumber })
    .optional(),
  weight: z
    .looseObject({ grams: nonNegative, kilograms: nonNegative })
    .optional(),
  bodyFat: z.looseObject({ percentage: nonNegative }).optional(),
});

const itemSchema = z.strictObject({
  dataType: z.string().min(1),
  dataPoint: dataPointSchema,
});
type DataPoint = z.output<typeof dataPointSchema>;

const sports: Readonly<Record<string, string>> = {
  RUNNING: "fitdata:running",
  RUNNING_TREADMILL: "fitdata:running",
  WALKING: "fitdata:walking",
  BIKING: "fitdata:cycling",
  BIKING_STATIONARY: "fitdata:indoor_cycling",
  SWIMMING: "fitdata:swimming",
  SWIMMING_POOL: "fitdata:swimming",
  SWIMMING_OPEN_WATER: "fitdata:swimming",
  STRENGTH_TRAINING: "fitdata:strength",
  WEIGHTLIFTING: "fitdata:strength",
  YOGA: "fitdata:yoga",
  PILATES: "fitdata:pilates",
  STRETCHING: "fitdata:mobility",
  ROWING: "fitdata:rowing",
  ROWING_MACHINE: "fitdata:rowing",
  HIGH_INTENSITY_INTERVAL_TRAINING: "fitdata:hiit",
  OTHER: "fitdata:other",
};

function stageCode(raw: string | undefined) {
  const v = raw?.trim().toUpperCase() ?? "";
  if (v.includes("DEEP")) return "fitdata:deep";
  if (v.includes("REM")) return "fitdata:rem";
  if (v.includes("LIGHT")) return "fitdata:light";
  if (v.includes("AWAKE") || v.includes("WAKE")) return "fitdata:awake";
  return undefined;
}

function device(dp: DataPoint) {
  const d = dp.dataSource?.device;
  if (!d?.model && !d?.manufacturer && !d?.type) return undefined;
  return {
    ...(d.manufacturer ? { manufacturer: d.manufacturer } : {}),
    ...(d.model ? { model: d.model } : {}),
    ...(d.type ? { deviceType: d.type.toLowerCase() } : {}),
  };
}

// Series data types: [metric, value, unit]. Interval data points (steps,
// calories) keep their interval; instant data points keep their instant.
const seriesTypes: Readonly<
  Record<
    string,
    (dp: DataPoint) => readonly [string, number | null | undefined, string]
  >
> = {
  steps: (dp) => ["fitdata:steps", dp.steps?.count, "1"],
  "heart-rate": (dp) => [
    "fitdata:heart_rate",
    dp.heartRate?.beatsPerMinute,
    "/min",
  ],
  "resting-heart-rate": (dp) => [
    "fitdata:heart_rate_resting",
    dp.restingHeartRate?.beatsPerMinute,
    "/min",
  ],
  "heart-rate-variability": (dp) => [
    "fitdata:hrv_rmssd",
    dp.heartRateVariability
      ?.rootMeanSquareOfSuccessiveDifferencesMilliseconds ??
      dp.heartRateVariability?.rmssd,
    "ms",
  ],
  "oxygen-saturation": (dp) => [
    "fitdata:oxygen_saturation",
    dp.oxygenSaturation?.percentage,
    "%",
  ],
  "respiratory-rate": (dp) => [
    "fitdata:respiratory_rate",
    dp.respiratoryRate?.breathsPerMinute,
    "/min",
  ],
  "active-calories-burned": (dp) => [
    "fitdata:energy_active",
    dp.activeCaloriesBurned?.kcal ?? dp.activeCaloriesBurned?.calories,
    "kcal",
  ],
  "basal-calories-burned": (dp) => [
    "fitdata:energy_basal",
    dp.basalCaloriesBurned?.kcal ?? dp.basalCaloriesBurned?.calories,
    "kcal",
  ],
  "skin-temperature": (dp) =>
    dp.skinTemperature?.deltaCelsius != null
      ? // A 1 Cel difference is 1 K.
        [
          "fitdata:skin_temperature_deviation",
          dp.skinTemperature.deltaCelsius,
          "K",
        ]
      : ["fitdata:skin_temperature", dp.skinTemperature?.celsius, "Cel"],
  weight: (dp) =>
    dp.weight?.kilograms != null
      ? ["fitdata:body_mass", dp.weight.kilograms, "kg"]
      : [
          "fitdata:body_mass",
          dp.weight?.grams != null ? dp.weight.grams / 1000 : undefined,
          "kg",
        ],
  "body-fat": (dp) => ["fitdata:body_fat", dp.bodyFat?.percentage, "%"],
};

/** Google Health data points → `fitness.workout`, `health.sleep`, and `core.measurement`. */
export function mapGoogleHealthDataPoints(
  input: unknown,
  context: MappingContext,
) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "google_health_data_point",
    schema: itemSchema,
    convert: ({ dataType, dataPoint: dp }, tools, original): WireRecord[] => {
      const startMs = parseTimestamp(dp.interval?.startTime);
      const endMs = parseTimestamp(dp.interval?.endTime);
      const sourceId =
        dp.id ??
        dp.name ??
        `${startMs ?? parseTimestamp(dp.instantTime) ?? "unknown"}`;
      const base = (entity: string) => {
        const b = tools.base(entity, sourceId, original, device(dp));
        const app = dp.dataSource?.application;
        const origin = app?.name ?? app?.packageName;
        if (origin) b.provenance.source.originalSource = origin;
        return b;
      };

      if (dataType === "exercise") {
        const window = requireWindow(
          tools,
          startMs,
          endMs,
          "/dataPoint/interval",
        );
        if (!window) return [];
        const m = dp.exercise?.metricsSummary;
        const raw = dp.exercise?.exerciseType
          ?.trim()
          .toUpperCase()
          .replace(/\s+/g, "_");
        return [
          {
            ...base("exercise"),
            kind: "fitness.workout",
            sport: sportCode(raw || "OTHER", sports, PROVIDER),
            interval: intervalFromMs(...window),
            ...(dp.exercise?.title ? { name: dp.exercise.title } : {}),
            metrics: metricList([
              ["fitdata:distance", m?.distanceMeters, "m"],
              ["fitdata:steps", m?.steps, "1"],
              ["fitdata:energy_active", m?.activeCalories, "kcal"],
              ["fitdata:energy_total", m?.calories, "kcal"],
              ["fitdata:heart_rate_min", m?.minHeartRate, "/min"],
              ["fitdata:heart_rate_mean", m?.averageHeartRate, "/min"],
              ["fitdata:heart_rate_max", m?.maxHeartRate, "/min"],
              ["fitdata:elevation_gain", m?.elevationGainMeters, "m"],
            ]),
          },
        ];
      }

      if (dataType === "sleep") {
        const window = requireWindow(
          tools,
          startMs,
          endMs,
          "/dataPoint/interval",
        );
        if (!window) return [];
        const s = dp.sleep?.summary;
        const phases: StageInterval[] = (dp.sleep?.stages ?? []).flatMap(
          (st) => {
            const stage = stageCode(st.stage);
            const a = parseTimestamp(st.interval?.startTime);
            const b = parseTimestamp(st.interval?.endTime);
            return stage && a !== undefined && b !== undefined
              ? [{ stage, startMs: a, endMs: b }]
              : [];
          },
        );
        const nap = dp.sleep?.metadata?.nap;
        return [
          {
            ...base("sleep"),
            kind: "health.sleep",
            interval: intervalFromMs(...window),
            ...(nap !== undefined ? { isNap: nap } : {}),
            stages: sleepStages(phases, ...window),
            metrics: metricList([
              ["fitdata:sleep_duration", s?.minutesAsleep, "min"],
              ["fitdata:sleep_time_in_bed", s?.minutesInBed, "min"],
              ["fitdata:sleep_efficiency", s?.efficiency, "%"],
              ["fitdata:sleep_deep_duration", s?.deepMinutes, "min"],
              ["fitdata:sleep_light_duration", s?.lightMinutes, "min"],
              ["fitdata:sleep_rem_duration", s?.remMinutes, "min"],
              ["fitdata:sleep_awake_duration", s?.minutesAwake, "min"],
            ]),
          },
        ];
      }

      const read = Object.hasOwn(seriesTypes, dataType)
        ? seriesTypes[dataType]
        : undefined;
      if (!read) {
        tools.issue({
          code: "unsupported_data_type",
          path: "/dataType",
          message: `Google Health data type ${dataType} has no reviewed mapping.`,
          severity: "warning",
        });
        return [];
      }
      const [metric, value, unit] = read(dp);
      if (value == null || !Number.isFinite(value))
        return noOutput(
          tools,
          "/dataPoint",
          "No usable value in this data point.",
        );
      const instant = parseTimestamp(dp.instantTime);
      const time =
        instant !== undefined
          ? { kind: "instant" as const, at: isoFromMs(instant) }
          : startMs !== undefined && endMs !== undefined && endMs >= startMs
            ? { kind: "interval" as const, ...intervalFromMs(startMs, endMs) }
            : startMs !== undefined
              ? { kind: "instant" as const, at: isoFromMs(startMs) }
              : undefined;
      if (!time) {
        requireWindow(tools, undefined, undefined, "/dataPoint/instantTime");
        return [];
      }
      return [
        {
          ...base(dataType),
          kind: "core.measurement",
          metric,
          time,
          value: { kind: "quantity", value, unit },
        },
      ];
    },
  });
}
