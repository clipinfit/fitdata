import { z } from "zod";
import { error } from "../validate-document.js";
import {
  type MappingContext,
  mapBatch,
  metricList,
  nullableNumber,
  sportCode,
} from "./shared.js";

const epochMs = z.number().nonnegative().max(253_402_300_799_000);

const segmentInputSchema = z.looseObject({
  kind: z.enum(["lap", "split", "length", "set"]),
  index: z.int().nonnegative(),
  startDatetime: epochMs.optional(),
  elapsedSeconds: nullableNumber,
  timerSeconds: nullableNumber,
  distanceMeters: nullableNumber,
  averageHeartRate: nullableNumber,
  maxHeartRate: nullableNumber,
  averageSpeed: nullableNumber,
  maxSpeed: nullableNumber,
  averagePower: nullableNumber,
  maxPower: nullableNumber,
  averageCadence: nullableNumber,
  strokes: nullableNumber,
  exercise: z.string().optional(),
  repetitions: nullableNumber,
  weight: nullableNumber,
  weightUnit: z.string().optional(),
  setType: z.string().optional(),
});

const zoneInputSchema = z.looseObject({
  kind: z.enum(["heart_rate", "power"]),
  zone: z.int().positive(),
  lowerBound: z.number().optional(),
  upperBound: z.number().optional(),
  seconds: z.number().nonnegative(),
});

const eventSchema = z.looseObject({
  _id: z.string().min(1),
  category: z.enum(["workout", "activity", "sleep"]),
  startDatetime: epochMs,
  endDatetime: epochMs,
  type: z.string().optional(),
  sourceName: z.string().optional(),
  externalId: z.string().optional(),
  // Workout summary metrics
  heartRateMin: nullableNumber,
  heartRateMax: nullableNumber,
  heartRateAvg: nullableNumber,
  energyBurned: nullableNumber,
  distance: nullableNumber,
  stepsCount: nullableNumber,
  maxSpeed: nullableNumber,
  maxWatts: nullableNumber,
  movingTimeSeconds: nullableNumber,
  totalElevationGain: nullableNumber,
  averageSpeed: nullableNumber,
  averageWatts: nullableNumber,
  // Sleep summary metrics
  sleepTotalDurationMinutes: nullableNumber,
  sleepTimeInBedMinutes: nullableNumber,
  sleepEfficiencyScore: nullableNumber,
  sleepDeepMinutes: nullableNumber,
  sleepRemMinutes: nullableNumber,
  sleepLightMinutes: nullableNumber,
  sleepAwakeMinutes: nullableNumber,
  isNap: z.boolean().optional(),
  sleepStages: z
    .array(
      z.strictObject({
        stage: z.string().min(1),
        startTime: epochMs,
        endTime: epochMs,
      }),
    )
    .optional(),
  // Optional attached workout enrichments
  segments: z.array(segmentInputSchema).max(5000).optional(),
  zones: z.array(zoneInputSchema).max(100).optional(),
});

// Provider metadata is caller-supplied because the event contract does not always carry it.
const eventInputSchema = z.strictObject({
  provider: z.string().min(1),
  dataSourceId: z.string().min(1),
  deviceModel: z.string().optional(),
  softwareVersion: z.string().optional(),
  deviceType: z.string().optional(),
  originalSourceName: z.string().optional(),
  event: eventSchema,
});

const knownSports: Readonly<Record<string, string>> = {
  running: "fitdata:running",
  trail_running: "fitdata:trail_running",
  cycling: "fitdata:cycling",
  indoor_cycling: "fitdata:indoor_cycling",
  swimming: "fitdata:swimming",
  walking: "fitdata:walking",
  hiking: "fitdata:hiking",
  rowing: "fitdata:rowing",
  strength_training: "fitdata:strength",
  hiit: "fitdata:hiit",
  yoga: "fitdata:yoga",
};

const stages: Readonly<Record<string, string>> = {
  deep: "fitdata:deep",
  light: "fitdata:light",
  rem: "fitdata:rem",
  awake: "fitdata:awake",
  asleep: "fitdata:asleep_unspecified",
  unknown: "fitdata:unknown",
  in_bed: "fitdata:in_bed",
  out_of_bed: "fitdata:out_of_bed",
};

export function mapWearablesEvents(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "convex-wearables",
    mapper: "wearables_event",
    schema: eventInputSchema,
    convert: (
      {
        event: e,
        provider,
        dataSourceId,
        deviceModel,
        softwareVersion,
        deviceType,
        originalSourceName,
      },
      tools,
      original,
    ) => {
      const base = tools.base(
        `event-${dataSourceId}`,
        e._id,
        original,
        e.sourceName,
      );
      base.provenance.source.provider = provider;
      if (e.externalId) base.provenance.source.externalId = e.externalId;
      if (originalSourceName)
        base.provenance.source.originalSource = originalSourceName;
      if (deviceModel || softwareVersion || deviceType) {
        base.provenance.source.device = {
          ...(deviceModel ? { model: deviceModel } : {}),
          ...(softwareVersion ? { softwareVersion } : {}),
          ...(deviceType ? { deviceType } : {}),
        };
      }
      const interval = {
        start: new Date(e.startDatetime).toISOString(),
        durationSeconds: (e.endDatetime - e.startDatetime) / 1000,
      };
      if (e.category === "sleep")
        return [
          {
            ...base,
            kind: "health.sleep",
            interval,
            ...(e.isNap !== undefined ? { isNap: e.isNap } : {}),
            metrics: metricList([
              ["fitdata:sleep_duration", e.sleepTotalDurationMinutes, "min"],
              ["fitdata:sleep_time_in_bed", e.sleepTimeInBedMinutes, "min"],
              ["fitdata:sleep_efficiency", e.sleepEfficiencyScore, "%"],
              ["fitdata:sleep_deep_duration", e.sleepDeepMinutes, "min"],
              ["fitdata:sleep_rem_duration", e.sleepRemMinutes, "min"],
              ["fitdata:sleep_light_duration", e.sleepLightMinutes, "min"],
              ["fitdata:sleep_awake_duration", e.sleepAwakeMinutes, "min"],
            ]),
            stages: (e.sleepStages ?? []).map((s) => ({
              stage: sportCode(s.stage, stages, "convex-wearables"),
              offsetSeconds: (s.startTime - e.startDatetime) / 1000,
              durationSeconds: (s.endTime - s.startTime) / 1000,
            })),
          },
        ];

      const segments = e.segments?.map((seg) => {
        const segMetrics = metricList([
          ["fitdata:distance", seg.distanceMeters, "m"],
          ["fitdata:heart_rate_mean", seg.averageHeartRate, "/min"],
          ["fitdata:heart_rate_max", seg.maxHeartRate, "/min"],
          ["fitdata:speed_mean", seg.averageSpeed, "m/s"],
          ["fitdata:speed_max", seg.maxSpeed, "m/s"],
          ["fitdata:power_mean", seg.averagePower, "W"],
          ["fitdata:power_max", seg.maxPower, "W"],
          ["fitdata:cadence", seg.averageCadence, "/min"],
          ["fitdata:swimming_strokes", seg.strokes, "1"],
          ["fitdata:repetitions", seg.repetitions, "1"],
        ]);
        const unit =
          seg.weightUnit === "lb" || seg.weightUnit === "lbs"
            ? "[lb_av]"
            : "kg";
        return {
          kind: seg.kind,
          index: seg.index,
          ...(seg.startDatetime !== undefined && seg.elapsedSeconds != null
            ? {
                interval: {
                  start: new Date(seg.startDatetime).toISOString(),
                  durationSeconds: seg.elapsedSeconds,
                },
              }
            : {}),
          ...(seg.elapsedSeconds != null
            ? { elapsedSeconds: seg.elapsedSeconds }
            : {}),
          ...(seg.timerSeconds != null
            ? { timerSeconds: seg.timerSeconds }
            : {}),
          ...(segMetrics.length ? { metrics: segMetrics } : {}),
          ...(seg.exercise ? { exercise: { opaque: seg.exercise } } : {}),
          ...(seg.weight != null
            ? {
                load: {
                  basis: "external_total" as const,
                  amount: { value: seg.weight, unit },
                },
              }
            : {}),
        };
      });

      const zones = e.zones?.map((z) => ({
        metric:
          z.kind === "heart_rate" ? "fitdata:heart_rate" : "fitdata:power",
        zone: z.zone,
        ...(z.lowerBound !== undefined ? { lowerBound: z.lowerBound } : {}),
        ...(z.upperBound !== undefined ? { upperBound: z.upperBound } : {}),
        unit: z.kind === "heart_rate" ? "/min" : "W",
        durationSeconds: z.seconds,
      }));

      return [
        {
          ...base,
          kind: "fitness.workout",
          interval,
          sport: sportCode(
            e.type ?? "unknown",
            knownSports,
            "convex-wearables",
          ),
          ...(e.movingTimeSeconds != null
            ? { movingSeconds: e.movingTimeSeconds }
            : {}),
          metrics: metricList([
            ["fitdata:distance", e.distance, "m"],
            ["fitdata:steps", e.stepsCount, "1"],
            ["convex-wearables:energy_burned", e.energyBurned, "kcal"],
            ["fitdata:heart_rate_min", e.heartRateMin, "/min"],
            ["fitdata:heart_rate_mean", e.heartRateAvg, "/min"],
            ["fitdata:heart_rate_max", e.heartRateMax, "/min"],
            ["fitdata:speed_mean", e.averageSpeed, "m/s"],
            ["fitdata:speed_max", e.maxSpeed, "m/s"],
            ["fitdata:power_mean", e.averageWatts, "W"],
            ["fitdata:power_max", e.maxWatts, "W"],
            ["fitdata:elevation_gain", e.totalElevationGain, "m"],
          ]),
          ...(segments?.length ? { segments } : {}),
          ...(zones?.length ? { zones } : {}),
        },
      ];
    },
  });
}

const point = z.looseObject({
  timestamp: epochMs,
  value: z.number(),
  resolution: z.enum(["raw", "rollup"]).optional(),
  bucketMinutes: z.number().positive().optional(),
  avg: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  last: z.number().optional(),
  lastRecordedAt: epochMs.optional(),
  count: z.int().positive().optional(),
});
const pointInputSchema = z.strictObject({
  provider: z.string().min(1),
  dataSourceId: z.string().min(1),
  seriesType: z.string().min(1),
  point,
});

// Reviewed crosswalk for @clipin/convex-wearables 2.1.0 SERIES_TYPES. Every
// upstream series type is in exactly one of WEARABLES_SERIES_MAP,
// WEARABLES_PROVIDER_SCORE_MAP, or WEARABLES_UNMAPPED_SERIES.
export const WEARABLES_SERIES_MAP: Readonly<
  Record<string, readonly [string, string]>
> = Object.freeze({
  // Cardiovascular
  heart_rate: ["fitdata:heart_rate", "/min"],
  resting_heart_rate: ["fitdata:heart_rate_resting", "/min"],
  heart_rate_variability_sdnn: ["fitdata:hrv_sdnn", "ms"],
  heart_rate_variability_rmssd: ["fitdata:hrv_rmssd", "ms"],
  heart_rate_recovery_one_minute: ["fitdata:heart_rate_recovery_1min", "/min"],
  walking_heart_rate_average: ["fitdata:heart_rate_walking_mean", "/min"],
  walking_heart_rate: ["fitdata:heart_rate_walking", "/min"],

  // Blood & respiratory
  oxygen_saturation: ["fitdata:oxygen_saturation", "%"],
  blood_glucose: ["fitdata:blood_glucose", "mg/dL"],
  blood_pressure_systolic: ["fitdata:blood_pressure_systolic", "mm[Hg]"],
  blood_pressure_diastolic: ["fitdata:blood_pressure_diastolic", "mm[Hg]"],
  respiratory_rate: ["fitdata:respiratory_rate", "/min"],
  sleeping_breathing_disturbances: ["fitdata:breathing_disturbances", "1"],
  blood_alcohol_content: ["fitdata:blood_alcohol", "mg/dL"],
  peripheral_perfusion_index: ["fitdata:peripheral_perfusion_index", "1"],
  forced_vital_capacity: ["fitdata:forced_vital_capacity", "L"],
  forced_expiratory_volume_1: ["fitdata:fev1", "L"],
  peak_expiratory_flow_rate: ["fitdata:peak_expiratory_flow", "L/min"],
  withings_pulse_wave_velocity: ["fitdata:pulse_wave_velocity", "m/s"],

  // Body composition
  height: ["fitdata:height", "cm"],
  weight: ["fitdata:body_mass", "kg"],
  body_fat_percentage: ["fitdata:body_fat", "%"],
  body_mass_index: ["fitdata:bmi", "kg/m2"],
  lean_body_mass: ["fitdata:lean_body_mass", "kg"],
  body_temperature: ["fitdata:body_temperature", "Cel"],
  basal_body_temperature: ["fitdata:basal_body_temperature", "Cel"],
  skin_temperature: ["fitdata:skin_temperature", "Cel"],
  // Upstream reports deviations in Cel; a temperature difference of 1 Cel is 1 K.
  skin_temperature_deviation: ["fitdata:skin_temperature_deviation", "K"],
  skin_temperature_trend_deviation: [
    "fitdata:skin_temperature_trend_deviation",
    "K",
  ],
  waist_circumference: ["fitdata:waist_circumference", "cm"],
  hip_circumference: ["fitdata:hip_circumference", "cm"],
  body_fat_mass: ["fitdata:body_fat_mass", "kg"],
  skeletal_muscle_mass: ["fitdata:skeletal_muscle_mass", "kg"],
  bone_mass: ["fitdata:bone_mass", "kg"],
  body_water_mass: ["fitdata:body_water_mass", "kg"],
  body_water_percentage: ["fitdata:body_water", "%"],

  // Fitness
  vo2_max: ["fitdata:vo2_max", "mL/min/kg"],
  six_minute_walk_test_distance: ["fitdata:six_minute_walk_distance", "m"],

  // Activity
  steps: ["fitdata:steps", "1"],
  energy: ["fitdata:energy_active", "kcal"],
  active_energy: ["fitdata:energy_active", "kcal"],
  basal_energy: ["fitdata:energy_basal", "kcal"],
  total_energy: ["fitdata:energy_total", "kcal"],
  total_calories: ["fitdata:energy_total", "kcal"],
  active_calories: ["fitdata:energy_active", "kcal"],
  stand_time: ["fitdata:stand_time", "min"],
  exercise_time: ["fitdata:exercise_time", "min"],
  active_time: ["fitdata:active_time", "min"],
  physical_effort: ["fitdata:physical_effort", "1"],
  flights_climbed: ["fitdata:flights_climbed", "1"],
  floors_climbed: ["fitdata:floors_climbed", "1"],
  average_met: ["fitdata:average_met", "[MET]"],

  // Distance & location
  distance: ["fitdata:distance", "m"],
  distance_walking_running: ["fitdata:distance_walking_running", "m"],
  distance_cycling: ["fitdata:distance_cycling", "m"],
  distance_swimming: ["fitdata:distance_swimming", "m"],
  distance_downhill_snow_sports: ["fitdata:distance_snow_sports", "m"],
  distance_other: ["fitdata:distance_other", "m"],
  elevation_gain: ["fitdata:elevation_gain", "m"],
  elevation: ["fitdata:altitude", "m"],
  latitude: ["fitdata:latitude", "deg"],
  longitude: ["fitdata:longitude", "deg"],

  // Walking kinematics
  walking_step_length: ["fitdata:walking_step_length", "cm"],
  walking_speed: ["fitdata:walking_speed", "m/s"],
  walking_double_support_percentage: ["fitdata:walking_double_support", "%"],
  walking_asymmetry_percentage: ["fitdata:walking_asymmetry", "%"],
  walking_steadiness: ["fitdata:walking_steadiness", "%"],
  stair_descent_speed: ["fitdata:stair_descent_speed", "m/s"],
  stair_ascent_speed: ["fitdata:stair_ascent_speed", "m/s"],

  // Running kinematics
  running_power: ["fitdata:running_power", "W"],
  running_speed: ["fitdata:running_speed", "m/s"],
  running_vertical_oscillation: ["fitdata:running_vertical_oscillation", "cm"],
  running_ground_contact_time: ["fitdata:running_ground_contact_time", "ms"],
  running_stride_length: ["fitdata:running_stride_length", "cm"],
  running_stance_time_balance: ["fitdata:running_stance_time_balance", "%"],
  running_vertical_ratio: ["fitdata:running_vertical_ratio", "%"],

  // Swimming
  swimming_stroke_count: ["fitdata:swimming_strokes", "1"],
  underwater_depth: ["fitdata:underwater_depth", "m"],

  // Generic activity
  cadence: ["fitdata:cadence", "/min"],
  power: ["fitdata:power", "W"],
  speed: ["fitdata:speed", "m/s"],
  workout_effort_score: ["fitdata:workout_effort_score", "1"],
  estimated_workout_effort_score: [
    "convex-wearables:estimated_workout_effort_score",
    "1",
  ],

  // Environmental
  environmental_audio_exposure: ["fitdata:audio_exposure_ambient", "dB"],
  headphone_audio_exposure: ["fitdata:audio_exposure_headphone", "dB"],
  environmental_sound_reduction: ["fitdata:sound_reduction", "dB"],
  time_in_daylight: ["fitdata:time_in_daylight", "min"],
  water_temperature: ["fitdata:water_temperature", "Cel"],
  uv_exposure: ["fitdata:uv_exposure", "1"],
  inhaler_usage: ["fitdata:inhaler_usage", "1"],
  weather_temperature: ["fitdata:air_temperature", "Cel"],
  weather_humidity: ["fitdata:weather_humidity", "%"],
  air_temperature: ["fitdata:air_temperature", "Cel"],

  // Provider-specific scores kept explicitly namespaced
  garmin_stress_level: ["garmin:stress_level", "1"],
  garmin_body_battery: ["garmin:body_battery", "1"],
  garmin_skin_temperature: ["fitdata:skin_temperature", "Cel"],
  garmin_fitness_age: ["garmin:fitness_age", "a"],
  hydration: ["fitdata:water_intake", "mL"],
});

// Provider-defined scores and estimates that share one upstream series type.
// Each provider computes them differently, so the metric takes the provider's
// namespace: `recovery_score` from Oura becomes `oura:recovery_score`.
export const WEARABLES_PROVIDER_SCORE_MAP: Readonly<
  Record<string, readonly [string, string]>
> = Object.freeze({
  recovery_score: ["recovery_score", "1"],
  cardiovascular_age: ["cardiovascular_age", "a"],
  breathing_disturbance_index: ["breathing_disturbance_index", "1"],
});

// Native score names, so the normalized path and the direct provider mappers
// emit the same code (for example Oura readiness is `oura:readiness_score`).
export const WEARABLES_PROVIDER_SCORE_NAMES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = Object.freeze({
  oura: { recovery_score: "readiness_score" },
  ultrahuman: { recovery_score: "recovery_index" },
  suunto: { recovery_score: "recovery_balance" },
});

// Reviewed upstream series types with no FitData mapping yet, and why.
export const WEARABLES_UNMAPPED_SERIES: Readonly<Record<string, string>> =
  Object.freeze({
    atrial_fibrillation_burden:
      "Clinical measure; needs a reviewed definition before a shared code.",
    electrodermal_activity:
      "Upstream unit is a count; the measured quantity is not established.",
    insulin_delivery:
      "Needs basal and bolus semantics and an insulin unit review.",
    nike_fuel: "Retired proprietary score with no active source.",
    number_of_alcoholic_beverages:
      "Intake count; belongs to a reviewed nutrition intake model.",
    number_of_times_fallen: "Event count; needs a reviewed fall event model.",
    push_count: "Wheelchair push count; needs a reviewed activity definition.",
    withings_metabolic_age:
      "convex-wearables 2.1.0 stores Withings measure type 155 (vascular age) under this series, not metabolic age (227). Map Withings payloads with mapWithingsMeasureGroups instead.",
  });

// Record codes need a lowercase namespace without underscores.
export function wearablesProviderNamespace(provider: string): string {
  const namespace = provider
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .replace(/-+$/, "");
  return namespace || "convex-wearables";
}

function seriesDefinition(seriesType: string, provider: string) {
  if (Object.hasOwn(WEARABLES_SERIES_MAP, seriesType))
    return WEARABLES_SERIES_MAP[seriesType];
  if (Object.hasOwn(WEARABLES_PROVIDER_SCORE_MAP, seriesType)) {
    const score = WEARABLES_PROVIDER_SCORE_MAP[seriesType];
    if (score) {
      const namespace = wearablesProviderNamespace(provider);
      const names = Object.hasOwn(WEARABLES_PROVIDER_SCORE_NAMES, namespace)
        ? WEARABLES_PROVIDER_SCORE_NAMES[namespace]
        : undefined;
      const name =
        names && Object.hasOwn(names, seriesType)
          ? names[seriesType]
          : score[0];
      return [`${namespace}:${name}`, score[1]] as const;
    }
  }
  return undefined;
}

export function mapWearablesPoints(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "convex-wearables",
    mapper: "wearables_point",
    schema: pointInputSchema,
    convert: (
      { point: p, provider, dataSourceId, seriesType },
      tools,
      original,
    ) => {
      const definition = seriesDefinition(seriesType, provider);
      if (!definition) {
        const reason = Object.hasOwn(WEARABLES_UNMAPPED_SERIES, seriesType)
          ? WEARABLES_UNMAPPED_SERIES[seriesType]
          : undefined;
        tools.issue(
          error(
            "unsupported_series",
            "/seriesType",
            reason
              ? `No FitData mapping for this series yet: ${reason}`
              : "This series needs a reviewed metric/unit mapping.",
          ),
        );
        return [];
      }
      const [metric, unit] = definition;
      if (p.resolution === "rollup") {
        if (
          p.bucketMinutes === undefined ||
          p.avg === undefined ||
          p.count === undefined
        ) {
          tools.issue(
            error(
              "incomplete_rollup",
              "/point",
              "A mean rollup needs bucketMinutes, avg, and count.",
            ),
          );
          return [];
        }
        // Include resolution and bucket width so raw points and rollups at the same timestamp never collide.
        const rollupBase = tools.base(
          `rollup-${dataSourceId}-${seriesType}-${p.bucketMinutes}m`,
          String(p.timestamp),
          original,
        );
        rollupBase.provenance.source.provider = provider;
        return [
          {
            ...rollupBase,
            kind: "core.summary",
            scope: { kind: "interval" },
            time: {
              kind: "interval",
              start: new Date(p.timestamp).toISOString(),
              durationSeconds: p.bucketMinutes * 60,
            },
            statistic: "mean",
            weighting: "samples",
            sampleCount: p.count,
            metrics: [{ metric, value: p.avg, unit }],
            rollups: [
              {
                metric,
                unit,
                mean: p.avg,
                ...(p.min !== undefined ? { min: p.min } : {}),
                ...(p.max !== undefined ? { max: p.max } : {}),
                ...(p.last !== undefined ? { last: p.last } : {}),
                ...(p.lastRecordedAt !== undefined
                  ? { lastAt: new Date(p.lastRecordedAt).toISOString() }
                  : {}),
                count: p.count,
                weighting: "samples",
              },
            ],
          },
        ];
      }
      const base = tools.base(
        `point-${dataSourceId}-${seriesType}`,
        String(p.timestamp),
        original,
      );
      base.provenance.source.provider = provider;
      if (p.resolution === undefined)
        tools.issue({
          code: "legacy_raw_assumption",
          path: "/point/resolution",
          message:
            "Legacy point without resolution treated as raw; verify the query contract.",
          severity: "warning",
        });
      return [
        {
          ...base,
          kind: "core.measurement",
          metric,
          time: { kind: "instant", at: new Date(p.timestamp).toISOString() },
          value: { kind: "quantity", value: p.value, unit },
        },
      ];
    },
  });
}

const menstrualCycleSchema = z.looseObject({
  _id: z.string().min(1),
  provider: z.string().min(1),
  externalId: z.string().optional(),
  periodStartDate: z.iso.date(),
  dayInCycle: z.int().positive().optional(),
  cycleLength: z.int().positive().optional(),
  predictedCycleLength: z.int().positive().optional(),
  periodLength: z.int().positive().optional(),
  currentPhaseType: z.string().optional(),
  isPredictedCycle: z.boolean().optional(),
  fertileWindowStart: z.int().positive().optional(),
  lengthOfFertileWindow: z.int().positive().optional(),
  isPregnant: z.boolean().optional(),
  pregnancyDueDate: z.iso.date().optional(),
});

const cyclePhases: Readonly<Record<string, string>> = {
  MENSTRUAL: "fitdata:menstrual",
  FOLLICULAR: "fitdata:follicular",
  OVULATION: "fitdata:ovulation",
  LUTEAL: "fitdata:luteal",
  FIRST_TRIMESTER: "fitdata:first_trimester",
  SECOND_TRIMESTER: "fitdata:second_trimester",
  THIRD_TRIMESTER: "fitdata:third_trimester",
};

export function mapWearablesMenstrualCycles(
  input: unknown,
  context: MappingContext,
) {
  return mapBatch({
    input,
    context,
    provider: "convex-wearables",
    mapper: "wearables_menstrual_cycle",
    schema: menstrualCycleSchema,
    convert: (c, tools, original) => {
      const base = tools.base("menstrual-cycle", c._id, original);
      base.provenance.source.provider = c.provider;
      if (c.externalId) base.provenance.source.externalId = c.externalId;
      const cycleLen = c.cycleLength ?? c.predictedCycleLength;
      return [
        {
          ...base,
          kind: "health.status",
          statusType: c.isPregnant
            ? "fitdata:pregnancy"
            : "fitdata:menstrual_phase",
          start: { kind: "date", date: c.periodStartDate },
          certainty: c.isPredictedCycle ? "predicted" : "observed",
          ...(c.currentPhaseType
            ? { phase: sportCode(c.currentPhaseType, cyclePhases, c.provider) }
            : {}),
          ...(c.dayInCycle !== undefined ? { cycleDay: c.dayInCycle } : {}),
          ...(cycleLen !== undefined ? { cycleLengthDays: cycleLen } : {}),
          ...(c.periodLength !== undefined
            ? { periodLengthDays: c.periodLength }
            : {}),
          ...(c.fertileWindowStart !== undefined
            ? { fertileWindowStartDay: c.fertileWindowStart }
            : {}),
          ...(c.lengthOfFertileWindow !== undefined
            ? { fertileWindowLengthDays: c.lengthOfFertileWindow }
            : {}),
          ...(c.pregnancyDueDate ? { dueDate: c.pregnancyDueDate } : {}),
        },
      ];
    },
  });
}
