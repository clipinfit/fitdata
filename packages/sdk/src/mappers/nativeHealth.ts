import { z } from "zod";
import { error } from "../validate-document.js";
import {
  type MappingContext,
  mapBatch,
  metricList,
  nullableNumber,
  sportCode,
} from "./shared.js";

const iso = z.iso.datetime({ offset: true });

// ---------------------------------------------------------------------------
// Apple HealthKit (independent from Android Health Connect)
// ---------------------------------------------------------------------------

const appleQuantityMap: Readonly<Record<string, readonly [string, string]>> = {
  HKQuantityTypeIdentifierHeartRate: ["fitdata:heart_rate", "/min"],
  HKQuantityTypeIdentifierRestingHeartRate: [
    "fitdata:heart_rate_resting",
    "/min",
  ],
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: ["fitdata:hrv_sdnn", "ms"],
  HKQuantityTypeIdentifierStepCount: ["fitdata:steps", "1"],
  HKQuantityTypeIdentifierActiveEnergyBurned: ["fitdata:energy_active", "kcal"],
  HKQuantityTypeIdentifierBasalEnergyBurned: ["fitdata:energy_basal", "kcal"],
  HKQuantityTypeIdentifierBodyMass: ["fitdata:body_mass", "kg"],
  HKQuantityTypeIdentifierBodyFatPercentage: ["fitdata:body_fat", "%"],
  HKQuantityTypeIdentifierOxygenSaturation: ["fitdata:oxygen_saturation", "%"],
  HKQuantityTypeIdentifierRespiratoryRate: ["fitdata:respiratory_rate", "/min"],
  HKQuantityTypeIdentifierVO2Max: ["fitdata:vo2_max", "mL/min/kg"],
  HKQuantityTypeIdentifierBloodGlucose: ["fitdata:blood_glucose", "mg/dL"],
  HKQuantityTypeIdentifierBodyTemperature: ["fitdata:body_temperature", "Cel"],
};

const appleSleepStages: Readonly<Record<string, string>> = {
  HKCategoryValueSleepAnalysisInBed: "fitdata:in_bed",
  HKCategoryValueSleepAnalysisAsleepUnspecified: "fitdata:asleep_unspecified",
  HKCategoryValueSleepAnalysisAwake: "fitdata:awake",
  HKCategoryValueSleepAnalysisAsleepCore: "fitdata:light",
  HKCategoryValueSleepAnalysisAsleepDeep: "fitdata:deep",
  HKCategoryValueSleepAnalysisAsleepREM: "fitdata:rem",
};

const appleSports: Readonly<Record<string, string>> = {
  HKWorkoutActivityTypeRunning: "fitdata:running",
  HKWorkoutActivityTypeCycling: "fitdata:cycling",
  HKWorkoutActivityTypeSwimming: "fitdata:swimming",
  HKWorkoutActivityTypeWalking: "fitdata:walking",
  HKWorkoutActivityTypeHiking: "fitdata:hiking",
  HKWorkoutActivityTypeTraditionalStrengthTraining: "fitdata:strength",
  HKWorkoutActivityTypeHighIntensityIntervalTraining: "fitdata:hiit",
  HKWorkoutActivityTypeYoga: "fitdata:yoga",
};

const appleRecordSchema = z.discriminatedUnion("recordKind", [
  z.looseObject({
    recordKind: z.literal("quantity"),
    uuid: z.string().min(1),
    identifier: z.string().min(1),
    startDate: iso,
    endDate: iso,
    value: z.number(),
    unit: z.string().optional(),
    sourceName: z.string().optional(),
    deviceModel: z.string().optional(),
  }),
  z.looseObject({
    recordKind: z.literal("workout"),
    uuid: z.string().min(1),
    activityType: z.string().min(1),
    startDate: iso,
    endDate: iso,
    totalEnergyBurnedKcal: nullableNumber,
    totalDistanceMeters: nullableNumber,
    sourceName: z.string().optional(),
    deviceModel: z.string().optional(),
  }),
  z.looseObject({
    recordKind: z.literal("sleep"),
    uuid: z.string().min(1),
    startDate: iso,
    endDate: iso,
    stages: z.array(
      z.strictObject({
        value: z.string().min(1),
        startDate: iso,
        endDate: iso,
      }),
    ),
    sourceName: z.string().optional(),
    deviceModel: z.string().optional(),
  }),
]);

/** Map structured Apple HealthKit payloads (distinct from Health Connect). */
export function mapAppleHealth(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "apple-health",
    mapper: "apple_health",
    schema: appleRecordSchema,
    convert: (rec, tools, original) => {
      const startMs = Date.parse(rec.startDate);
      const endMs = Date.parse(rec.endDate);
      if (endMs < startMs) {
        tools.issue(
          error("invalid_interval", "/endDate", "endDate precedes startDate."),
        );
        return [];
      }
      const base = tools.base(
        rec.recordKind,
        rec.uuid,
        original,
        rec.deviceModel
          ? { manufacturer: "Apple", model: rec.deviceModel }
          : undefined,
      );
      if (rec.sourceName)
        base.provenance.source.originalSource = rec.sourceName;

      if (rec.recordKind === "quantity") {
        const mapped = Object.hasOwn(appleQuantityMap, rec.identifier)
          ? appleQuantityMap[rec.identifier]
          : undefined;
        if (!mapped) {
          tools.issue(
            error(
              "unsupported_apple_identifier",
              "/identifier",
              `Unsupported Apple Health identifier ${rec.identifier}.`,
            ),
          );
          return [];
        }
        const [metric, unit] = mapped;
        return [
          {
            ...base,
            kind: "core.measurement",
            metric,
            time:
              startMs === endMs
                ? { kind: "instant", at: rec.startDate }
                : {
                    kind: "interval",
                    start: rec.startDate,
                    durationSeconds: (endMs - startMs) / 1000,
                  },
            value: { kind: "quantity", value: rec.value, unit },
          },
        ];
      }

      if (rec.recordKind === "workout") {
        return [
          {
            ...base,
            kind: "fitness.workout",
            sport: sportCode(rec.activityType, appleSports, "apple-health"),
            interval: {
              start: rec.startDate,
              durationSeconds: (endMs - startMs) / 1000,
            },
            status: "completed",
            metrics: metricList([
              ["fitdata:energy_active", rec.totalEnergyBurnedKcal, "kcal"],
              ["fitdata:distance", rec.totalDistanceMeters, "m"],
            ]),
          },
        ];
      }

      return [
        {
          ...base,
          kind: "health.sleep",
          interval: {
            start: rec.startDate,
            durationSeconds: (endMs - startMs) / 1000,
          },
          metrics: [],
          stages: rec.stages.map((s) => ({
            stage: sportCode(s.value, appleSleepStages, "apple-health"),
            offsetSeconds: (Date.parse(s.startDate) - startMs) / 1000,
            durationSeconds:
              (Date.parse(s.endDate) - Date.parse(s.startDate)) / 1000,
          })),
        },
      ];
    },
  });
}

// ---------------------------------------------------------------------------
// Android Health Connect (independent from Apple HealthKit)
// ---------------------------------------------------------------------------

// Health Connect SleepSessionRecord stage integer constants.
const hcSleepStages: Readonly<Record<number, string>> = {
  0: "fitdata:unknown",
  1: "fitdata:awake",
  2: "fitdata:asleep_unspecified",
  3: "fitdata:out_of_bed",
  4: "fitdata:light",
  5: "fitdata:deep",
  6: "fitdata:rem",
  7: "fitdata:awake",
};

const hcSports: Readonly<Record<string, string>> = {
  RUNNING: "fitdata:running",
  BIKING: "fitdata:cycling",
  BIKING_STATIONARY: "fitdata:indoor_cycling",
  SWIMMING_POOL: "fitdata:swimming",
  SWIMMING_OPEN_WATER: "fitdata:swimming",
  WALKING: "fitdata:walking",
  HIKING: "fitdata:hiking",
  STRENGTH_TRAINING: "fitdata:strength",
  HIGH_INTENSITY_INTERVAL_TRAINING: "fitdata:hiit",
  YOGA: "fitdata:yoga",
};

const hcMetadataSchema = z.looseObject({
  id: z.string().min(1),
  dataOrigin: z.string().optional(),
  deviceManufacturer: z.string().optional(),
  deviceModel: z.string().optional(),
});

const hcRecordSchema = z.discriminatedUnion("recordType", [
  z.looseObject({
    recordType: z.literal("ExerciseSession"),
    metadata: hcMetadataSchema,
    exerciseType: z.string().min(1),
    title: z.string().optional(),
    startTime: iso,
    endTime: iso,
  }),
  z.looseObject({
    recordType: z.literal("SleepSession"),
    metadata: hcMetadataSchema,
    startTime: iso,
    endTime: iso,
    stages: z.array(
      z.strictObject({
        stage: z.int().min(0).max(7),
        startTime: iso,
        endTime: iso,
      }),
    ),
  }),
  z.looseObject({
    recordType: z.literal("HeartRate"),
    metadata: hcMetadataSchema,
    startTime: iso,
    endTime: iso,
    samples: z
      .array(
        z.strictObject({
          time: iso,
          beatsPerMinute: z.number().nonnegative(),
        }),
      )
      .min(1),
  }),
  z.looseObject({
    recordType: z.literal("Weight"),
    metadata: hcMetadataSchema,
    time: iso,
    weightKilograms: z.number().nonnegative(),
  }),
  z.looseObject({
    recordType: z.literal("Steps"),
    metadata: hcMetadataSchema,
    startTime: iso,
    endTime: iso,
    count: z.int().nonnegative(),
  }),
]);

/** Map native Android Health Connect records (distinct from Apple HealthKit). */
export function mapHealthConnect(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "health-connect",
    mapper: "health_connect",
    schema: hcRecordSchema,
    convert: (rec, tools, original) => {
      const device =
        rec.metadata.deviceManufacturer || rec.metadata.deviceModel
          ? {
              ...(rec.metadata.deviceManufacturer
                ? { manufacturer: rec.metadata.deviceManufacturer }
                : {}),
              ...(rec.metadata.deviceModel
                ? { model: rec.metadata.deviceModel }
                : {}),
            }
          : undefined;
      const base = tools.base(
        rec.recordType.toLowerCase(),
        rec.metadata.id,
        original,
        device,
      );
      if (rec.metadata.dataOrigin)
        base.provenance.source.originalSource = rec.metadata.dataOrigin;

      if (rec.recordType === "Weight") {
        return [
          {
            ...base,
            kind: "core.measurement",
            metric: "fitdata:body_mass",
            time: { kind: "instant", at: rec.time },
            value: {
              kind: "quantity",
              value: rec.weightKilograms,
              unit: "kg",
            },
          },
        ];
      }

      const startMs = Date.parse(rec.startTime);
      const endMs = Date.parse(rec.endTime);
      if (endMs < startMs) {
        tools.issue(
          error("invalid_interval", "/endTime", "endTime precedes startTime."),
        );
        return [];
      }
      const interval = {
        start: rec.startTime,
        durationSeconds: (endMs - startMs) / 1000,
      };

      if (rec.recordType === "Steps") {
        return [
          {
            ...base,
            kind: "core.measurement",
            metric: "fitdata:steps",
            time: { kind: "interval", ...interval },
            value: { kind: "quantity", value: rec.count, unit: "1" },
          },
        ];
      }

      if (rec.recordType === "ExerciseSession") {
        return [
          {
            ...base,
            kind: "fitness.workout",
            sport: sportCode(rec.exerciseType, hcSports, "health-connect"),
            ...(rec.title ? { name: rec.title } : {}),
            interval,
            status: "completed",
          },
        ];
      }

      if (rec.recordType === "SleepSession") {
        return [
          {
            ...base,
            kind: "health.sleep",
            interval,
            metrics: [],
            stages: rec.stages.map((s) => ({
              stage: hcSleepStages[s.stage] ?? "fitdata:unknown",
              offsetSeconds: (Date.parse(s.startTime) - startMs) / 1000,
              durationSeconds:
                (Date.parse(s.endTime) - Date.parse(s.startTime)) / 1000,
            })),
          },
        ];
      }

      // HeartRate series
      const sorted = [...rec.samples].sort(
        (a, b) => Date.parse(a.time) - Date.parse(b.time),
      );
      return [
        {
          ...base,
          kind: "core.series",
          interval,
          channels: [{ metric: "fitdata:heart_rate", unit: "/min" }],
          timing: {
            kind: "irregular",
            offsetsSeconds: sorted.map(
              (s) => (Date.parse(s.time) - startMs) / 1000,
            ),
          },
          samples: sorted.map((s) => [s.beatsPerMinute]),
          resolution: "source",
        },
      ];
    },
  });
}
