import { z } from "zod";
import type { WireRecord } from "../schema.js";
import {
  daySummary,
  intervalFromMs,
  isoFromMs,
  noOutput,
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
// Field names follow the v4 REST discovery document: each data point holds one
// type-specific object (`heartRate`, `steps`, `exercise`, ...), sample types use
// `sampleTime.physicalTime`, interval and session types use `interval`, daily
// types use a civil `date`, and int64 values arrive as JSON strings.
// This is the cloud API. Android Health Connect records use mapHealthConnect.

const PROVIDER = "google-health";

/** proto3 JSON int64: a decimal string, or a number from lenient encoders. */
const int64 = z
  .union([z.string().regex(/^-?\d{1,18}$/), z.int()])
  .transform(Number)
  .optional();
const double = z.number().refine(Number.isFinite).optional();

const sampleTime = z
  .looseObject({ physicalTime: z.string().optional() })
  .optional();
const interval = z
  .looseObject({
    startTime: z.string().optional(),
    endTime: z.string().optional(),
  })
  .optional();
const civilDate = z
  .looseObject({
    year: z.int().min(1).max(9999),
    month: z.int().min(1).max(12),
    day: z.int().min(1).max(31),
  })
  .optional();

const dataPointSchema = z.looseObject({
  name: z.string().optional(),
  dataSource: z
    .looseObject({
      platform: z.string().optional(),
      recordingMethod: z.string().optional(),
      application: z
        .looseObject({
          packageName: z.string().optional(),
          webClientId: z.string().optional(),
          googleWebClientId: z.string().optional(),
        })
        .optional(),
      device: z
        .looseObject({
          manufacturer: z.string().optional(),
          displayName: z.string().optional(),
          formFactor: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  exercise: z
    .looseObject({
      exerciseType: z.string().optional(),
      displayName: z.string().optional(),
      interval,
      activeDuration: z.string().optional(),
      metricsSummary: z
        .looseObject({
          caloriesKcal: double,
          distanceMillimeters: double,
          steps: int64,
          averageHeartRateBeatsPerMinute: int64,
          elevationGainMillimeters: double,
          averageSpeedMillimetersPerSecond: double,
        })
        .optional(),
    })
    .optional(),
  sleep: z
    .looseObject({
      interval,
      metadata: z.looseObject({ nap: z.boolean().optional() }).optional(),
      stages: z
        .array(
          z.looseObject({
            type: z.string().optional(),
            startTime: z.string().optional(),
            endTime: z.string().optional(),
          }),
        )
        .max(10_000)
        .optional(),
      summary: z
        .looseObject({
          minutesAsleep: int64,
          minutesAwake: int64,
          minutesInSleepPeriod: int64,
          minutesToFallAsleep: int64,
          stagesSummary: z
            .array(
              z.looseObject({ type: z.string().optional(), minutes: int64 }),
            )
            .max(20)
            .optional(),
        })
        .optional(),
    })
    .optional(),
  steps: z.looseObject({ interval, count: int64 }).optional(),
  distance: z.looseObject({ interval, millimeters: int64 }).optional(),
  floors: z.looseObject({ interval, count: int64 }).optional(),
  activeEnergyBurned: z.looseObject({ interval, kcal: double }).optional(),
  basalEnergyBurned: z.looseObject({ interval, kcal: double }).optional(),
  heartRate: z.looseObject({ sampleTime, beatsPerMinute: int64 }).optional(),
  heartRateVariability: z
    .looseObject({
      sampleTime,
      rootMeanSquareOfSuccessiveDifferencesMilliseconds: double,
    })
    .optional(),
  oxygenSaturation: z
    .looseObject({ sampleTime, percentage: double })
    .optional(),
  weight: z.looseObject({ sampleTime, weightGrams: double }).optional(),
  bodyFat: z.looseObject({ sampleTime, percentage: double }).optional(),
  height: z.looseObject({ sampleTime, heightMillimeters: int64 }).optional(),
  vo2Max: z.looseObject({ sampleTime, vo2Max: double }).optional(),
  bloodGlucose: z
    .looseObject({ sampleTime, bloodGlucoseMilligramsPerDeciliter: double })
    .optional(),
  coreBodyTemperature: z
    .looseObject({ sampleTime, temperatureCelsius: double })
    .optional(),
  dailyRestingHeartRate: z
    .looseObject({ date: civilDate, beatsPerMinute: int64 })
    .optional(),
  dailyHeartRateVariability: z
    .looseObject({
      date: civilDate,
      averageHeartRateVariabilityMilliseconds: double,
    })
    .optional(),
  dailyOxygenSaturation: z
    .looseObject({ date: civilDate, averagePercentage: double })
    .optional(),
  dailyRespiratoryRate: z
    .looseObject({ date: civilDate, breathsPerMinute: double })
    .optional(),
  dailySleepTemperatureDerivations: z
    .looseObject({ date: civilDate, nightlyTemperatureCelsius: double })
    .optional(),
});

const itemSchema = z.strictObject({
  dataType: z.string().min(1),
  dataPoint: dataPointSchema,
});
type DataPoint = z.output<typeof dataPointSchema>;
type Interval = z.output<typeof interval>;
type SampleTime = z.output<typeof sampleTime>;
type CivilDate = z.output<typeof civilDate>;

const sports: Readonly<Record<string, string>> = {
  RUNNING: "fitdata:running",
  TREADMILL: "fitdata:running",
  TRAIL_RUN: "fitdata:running",
  TRACK_RUN: "fitdata:running",
  WALKING: "fitdata:walking",
  TREADMILL_WALK: "fitdata:walking",
  POWER_WALKING: "fitdata:walking",
  BIKING: "fitdata:cycling",
  OUTDOOR_BIKE: "fitdata:cycling",
  MOUNTAIN_BIKE: "fitdata:cycling",
  STATIONARY_BIKE: "fitdata:indoor_cycling",
  SPINNING: "fitdata:indoor_cycling",
  SWIMMING: "fitdata:swimming",
  SWIMMING_POOL: "fitdata:swimming",
  SWIMMING_OPEN_WATER: "fitdata:swimming",
  STRENGTH_TRAINING: "fitdata:strength",
  WEIGHTLIFTING: "fitdata:strength",
  WEIGHTS: "fitdata:strength",
  YOGA: "fitdata:yoga",
  PILATES: "fitdata:pilates",
  STRETCHING: "fitdata:mobility",
  MOBILITY_TRAINING: "fitdata:mobility",
  ROWING: "fitdata:rowing",
  ROWING_MACHINE: "fitdata:rowing",
  HIIT: "fitdata:hiit",
  OTHER: "fitdata:other",
};

// v4 SleepStage types. RESTLESS has no FitData equivalent, so it keeps the
// provider namespace.
const stageCodes: Readonly<Record<string, string>> = {
  AWAKE: "fitdata:awake",
  LIGHT: "fitdata:light",
  DEEP: "fitdata:deep",
  REM: "fitdata:rem",
  ASLEEP: "fitdata:asleep_unspecified",
  RESTLESS: "google-health:restless",
};

const stageDurations: Readonly<Record<string, string>> = {
  DEEP: "fitdata:sleep_deep_duration",
  LIGHT: "fitdata:sleep_light_duration",
  REM: "fitdata:sleep_rem_duration",
};

function device(dp: DataPoint) {
  const d = dp.dataSource?.device;
  const formFactor =
    d?.formFactor && d.formFactor !== "FORM_FACTOR_UNSPECIFIED"
      ? d.formFactor.toLowerCase()
      : undefined;
  if (!d || (!d.displayName && !d.manufacturer && !formFactor))
    return undefined;
  return {
    ...(d.manufacturer ? { manufacturer: d.manufacturer } : {}),
    ...(d.displayName ? { model: d.displayName } : {}),
    ...(formFactor ? { deviceType: formFactor } : {}),
  };
}

/**
 * Most data points have no `name`. Without one, the record ID combines the
 * observation time with the data source, so two devices that report the same
 * interval keep separate records and an exact replay keeps the same ID.
 */
function sourceKey(dp: DataSource) {
  const d = dp.dataSource;
  return [
    d?.platform,
    d?.recordingMethod,
    d?.application?.packageName,
    d?.application?.webClientId,
    d?.application?.googleWebClientId,
    d?.device?.manufacturer,
    d?.device?.displayName,
    d?.device?.formFactor,
  ]
    .map((part) => part ?? "")
    .join("|");
}
type DataSource = Pick<DataPoint, "dataSource">;

const window = (i: Interval) =>
  [parseTimestamp(i?.startTime), parseTimestamp(i?.endTime)] as const;

const isoDate = (d: CivilDate) =>
  d
    ? `${String(d.year).padStart(4, "0")}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`
    : undefined;

/** google.protobuf.Duration JSON ("3600s", "1.5s") → seconds. */
function durationSeconds(value: string | undefined) {
  const match = value?.match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Number(match[1]) : undefined;
}

const per1000 = (value: number | undefined) =>
  value === undefined ? undefined : value / 1000;

type Reading = readonly [string, number | undefined, string];
type Sample = { kind: "sample"; time: SampleTime; read: Reading };
type Span = { kind: "interval"; time: Interval; read: Reading };
type Daily = { kind: "daily"; date: CivilDate; read: Reading };

// Reviewed single-value data types.
const valueTypes: Readonly<
  Record<string, (dp: DataPoint) => Sample | Span | Daily | undefined>
> = {
  steps: (dp) =>
    dp.steps && {
      kind: "interval",
      time: dp.steps.interval,
      read: ["fitdata:steps", dp.steps.count, "1"],
    },
  distance: (dp) =>
    dp.distance && {
      kind: "interval",
      time: dp.distance.interval,
      read: ["fitdata:distance", per1000(dp.distance.millimeters), "m"],
    },
  floors: (dp) =>
    dp.floors && {
      kind: "interval",
      time: dp.floors.interval,
      read: ["fitdata:floors_climbed", dp.floors.count, "1"],
    },
  "active-energy-burned": (dp) =>
    dp.activeEnergyBurned && {
      kind: "interval",
      time: dp.activeEnergyBurned.interval,
      read: ["fitdata:energy_active", dp.activeEnergyBurned.kcal, "kcal"],
    },
  "basal-energy-burned": (dp) =>
    dp.basalEnergyBurned && {
      kind: "interval",
      time: dp.basalEnergyBurned.interval,
      read: ["fitdata:energy_basal", dp.basalEnergyBurned.kcal, "kcal"],
    },
  "heart-rate": (dp) =>
    dp.heartRate && {
      kind: "sample",
      time: dp.heartRate.sampleTime,
      read: ["fitdata:heart_rate", dp.heartRate.beatsPerMinute, "/min"],
    },
  "heart-rate-variability": (dp) =>
    dp.heartRateVariability && {
      kind: "sample",
      time: dp.heartRateVariability.sampleTime,
      read: [
        "fitdata:hrv_rmssd",
        dp.heartRateVariability
          .rootMeanSquareOfSuccessiveDifferencesMilliseconds,
        "ms",
      ],
    },
  "oxygen-saturation": (dp) =>
    dp.oxygenSaturation && {
      kind: "sample",
      time: dp.oxygenSaturation.sampleTime,
      read: ["fitdata:oxygen_saturation", dp.oxygenSaturation.percentage, "%"],
    },
  weight: (dp) =>
    dp.weight && {
      kind: "sample",
      time: dp.weight.sampleTime,
      read: ["fitdata:body_mass", per1000(dp.weight.weightGrams), "kg"],
    },
  "body-fat": (dp) =>
    dp.bodyFat && {
      kind: "sample",
      time: dp.bodyFat.sampleTime,
      read: ["fitdata:body_fat", dp.bodyFat.percentage, "%"],
    },
  height: (dp) =>
    dp.height && {
      kind: "sample",
      time: dp.height.sampleTime,
      read: ["fitdata:height", per1000(dp.height.heightMillimeters), "m"],
    },
  "vo2-max": (dp) =>
    dp.vo2Max && {
      kind: "sample",
      time: dp.vo2Max.sampleTime,
      read: ["fitdata:vo2_max", dp.vo2Max.vo2Max, "mL/min/kg"],
    },
  "blood-glucose": (dp) =>
    dp.bloodGlucose && {
      kind: "sample",
      time: dp.bloodGlucose.sampleTime,
      read: [
        "fitdata:blood_glucose",
        dp.bloodGlucose.bloodGlucoseMilligramsPerDeciliter,
        "mg/dL",
      ],
    },
  "core-body-temperature": (dp) =>
    dp.coreBodyTemperature && {
      kind: "sample",
      time: dp.coreBodyTemperature.sampleTime,
      read: [
        "fitdata:body_temperature",
        dp.coreBodyTemperature.temperatureCelsius,
        "Cel",
      ],
    },
  "daily-resting-heart-rate": (dp) =>
    dp.dailyRestingHeartRate && {
      kind: "daily",
      date: dp.dailyRestingHeartRate.date,
      read: [
        "fitdata:heart_rate_resting",
        dp.dailyRestingHeartRate.beatsPerMinute,
        "/min",
      ],
    },
  "daily-heart-rate-variability": (dp) =>
    dp.dailyHeartRateVariability && {
      kind: "daily",
      date: dp.dailyHeartRateVariability.date,
      read: [
        "fitdata:hrv_rmssd",
        dp.dailyHeartRateVariability.averageHeartRateVariabilityMilliseconds,
        "ms",
      ],
    },
  "daily-oxygen-saturation": (dp) =>
    dp.dailyOxygenSaturation && {
      kind: "daily",
      date: dp.dailyOxygenSaturation.date,
      read: [
        "fitdata:oxygen_saturation",
        dp.dailyOxygenSaturation.averagePercentage,
        "%",
      ],
    },
  "daily-respiratory-rate": (dp) =>
    dp.dailyRespiratoryRate && {
      kind: "daily",
      date: dp.dailyRespiratoryRate.date,
      read: [
        "fitdata:respiratory_rate",
        dp.dailyRespiratoryRate.breathsPerMinute,
        "/min",
      ],
    },
  "daily-sleep-temperature-derivations": (dp) =>
    dp.dailySleepTemperatureDerivations && {
      kind: "daily",
      date: dp.dailySleepTemperatureDerivations.date,
      read: [
        "fitdata:skin_temperature",
        dp.dailySleepTemperatureDerivations.nightlyTemperatureCelsius,
        "Cel",
      ],
    },
};

/** Google Health data points → `fitness.workout`, `health.sleep`, `core.measurement`, and day `core.summary`. */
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
      const base = (entity: string, fallbackId: string) => {
        const b = tools.base(
          entity,
          // Google sends an empty name for most data types.
          dp.name || `${fallbackId}-${sourceKey(dp)}`,
          original,
          device(dp),
        );
        const app = dp.dataSource?.application?.packageName;
        if (app) b.provenance.source.originalSource = app;
        return b;
      };

      if (dataType === "exercise") {
        const e = dp.exercise;
        const span = requireWindow(
          tools,
          ...window(e?.interval),
          "/dataPoint/exercise/interval",
        );
        if (!span) return [];
        const m = e?.metricsSummary;
        const raw = e?.exerciseType?.trim().toUpperCase();
        return [
          {
            ...base("exercise", `exercise-${span[0]}-${span[1]}`),
            kind: "fitness.workout",
            sport: sportCode(
              raw && raw !== "EXERCISE_TYPE_UNSPECIFIED" ? raw : "OTHER",
              sports,
              PROVIDER,
            ),
            interval: intervalFromMs(...span),
            ...(e?.displayName ? { name: e.displayName } : {}),
            metrics: metricList([
              ["fitdata:active_time", durationSeconds(e?.activeDuration), "s"],
              ["fitdata:distance", per1000(m?.distanceMillimeters), "m"],
              ["fitdata:steps", m?.steps, "1"],
              ["fitdata:energy_total", m?.caloriesKcal, "kcal"],
              [
                "fitdata:heart_rate_mean",
                m?.averageHeartRateBeatsPerMinute,
                "/min",
              ],
              [
                "fitdata:speed_mean",
                per1000(m?.averageSpeedMillimetersPerSecond),
                "m/s",
              ],
              [
                "fitdata:elevation_gain",
                per1000(m?.elevationGainMillimeters),
                "m",
              ],
            ]),
          },
        ];
      }

      if (dataType === "sleep") {
        const s = dp.sleep;
        const span = requireWindow(
          tools,
          ...window(s?.interval),
          "/dataPoint/sleep/interval",
        );
        if (!span) return [];
        const phases: StageInterval[] = (s?.stages ?? []).flatMap((st) => {
          const stage = st.type ? stageCodes[st.type] : undefined;
          const a = parseTimestamp(st.startTime);
          const b = parseTimestamp(st.endTime);
          return stage && a !== undefined && b !== undefined
            ? [{ stage, startMs: a, endMs: b }]
            : [];
        });
        const summary = s?.summary;
        const minutesByStage = new Map(
          (summary?.stagesSummary ?? []).flatMap((st) =>
            st.type && st.minutes !== undefined
              ? [[st.type, st.minutes] as const]
              : [],
          ),
        );
        const nap = s?.metadata?.nap;
        return [
          {
            ...base("sleep", `sleep-${span[0]}-${span[1]}`),
            kind: "health.sleep",
            interval: intervalFromMs(...span),
            ...(nap !== undefined ? { isNap: nap } : {}),
            stages: sleepStages(phases, ...span),
            metrics: metricList([
              ["fitdata:sleep_duration", summary?.minutesAsleep, "min"],
              [
                "fitdata:sleep_time_in_bed",
                summary?.minutesInSleepPeriod,
                "min",
              ],
              ["fitdata:sleep_awake_duration", summary?.minutesAwake, "min"],
              ["fitdata:sleep_latency", summary?.minutesToFallAsleep, "min"],
              ...Object.entries(stageDurations).map(
                ([type, metric]) =>
                  [metric, minutesByStage.get(type), "min"] as const,
              ),
            ]),
          },
        ];
      }

      const reader = Object.hasOwn(valueTypes, dataType)
        ? valueTypes[dataType]
        : undefined;
      if (!reader) {
        tools.issue({
          code: "unsupported_data_type",
          path: "/dataType",
          message: `Google Health data type ${dataType} has no reviewed mapping.`,
          severity: "warning",
        });
        return [];
      }
      const reading = reader(dp);
      const [metric, value, unit] = reading?.read ?? ["", undefined, ""];
      if (!reading || value === undefined || !Number.isFinite(value))
        return noOutput(
          tools,
          "/dataPoint",
          `No usable ${dataType} value in this data point.`,
        );

      if (reading.kind === "daily") {
        const date = isoDate(reading.date);
        if (!date) {
          requireWindow(tools, undefined, undefined, "/dataPoint/date");
          return [];
        }
        return daySummary(base(dataType, `${dataType}-${date}`), date, [
          [metric, value, unit],
        ]);
      }

      const time =
        reading.kind === "sample"
          ? (() => {
              const at = parseTimestamp(reading.time?.physicalTime);
              return at === undefined
                ? undefined
                : { kind: "instant" as const, at: isoFromMs(at) };
            })()
          : (() => {
              const [a, b] = window(reading.time);
              return a !== undefined && b !== undefined && b >= a
                ? { kind: "interval" as const, ...intervalFromMs(a, b) }
                : undefined;
            })();
      if (!time) {
        requireWindow(
          tools,
          undefined,
          undefined,
          reading.kind === "sample"
            ? "/dataPoint/sampleTime/physicalTime"
            : "/dataPoint/interval",
        );
        return [];
      }
      const timeKey =
        time.kind === "instant"
          ? time.at
          : `${time.start}-${time.durationSeconds}`;
      return [
        {
          ...base(dataType, `${dataType}-${timeKey}`),
          kind: "core.measurement",
          metric,
          time,
          value: { kind: "quantity", value, unit },
        },
      ];
    },
  });
}
