import { z } from "zod";
import type { WireRecord } from "../schema.js";
import {
  daySummary,
  intervalFromMs,
  isoFromMs,
  nonNegative,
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

// Oura Ring API v2 (https://cloud.ouraring.com/v2/docs) collection documents.
// Pass the items of a collection response's `data` array.

const PROVIDER = "oura";
const ring = { manufacturer: "Oura", deviceType: "ring" } as const;

const sports: Readonly<Record<string, string>> = {
  running: "fitdata:running",
  treadmill_running: "fitdata:running",
  walking: "fitdata:walking",
  cycling: "fitdata:cycling",
  indoor_cycling: "fitdata:indoor_cycling",
  swimming: "fitdata:swimming",
  strength_training: "fitdata:strength",
  weight_training: "fitdata:strength",
  yoga: "fitdata:yoga",
  pilates: "fitdata:pilates",
  stretching: "fitdata:mobility",
  rowing: "fitdata:rowing",
  indoor_rowing: "fitdata:rowing",
  hiit: "fitdata:hiit",
  other: "fitdata:other",
};

// sleep_phase_5_min: one character per five minutes from bedtime_start.
const phaseStages: Readonly<Record<string, string>> = {
  "1": "fitdata:deep",
  "2": "fitdata:light",
  "3": "fitdata:rem",
  "4": "fitdata:awake",
};

const day = z.iso.date();

const workoutSchema = z.looseObject({
  id: z.string().min(1),
  activity: z.string().min(1),
  start_datetime: z.string().min(1),
  end_datetime: z.string().min(1),
  calories: nonNegative,
  distance: nonNegative,
  label: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
});

/** Oura `/v2/usercollection/workout` documents → `fitness.workout`. */
export function mapOuraWorkouts(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_workout",
    schema: workoutSchema,
    convert: (w, tools, original) => {
      const window = requireWindow(
        tools,
        parseTimestamp(w.start_datetime),
        parseTimestamp(w.end_datetime),
        "/start_datetime",
      );
      if (!window) return [];
      const base = tools.base("workout", w.id, original);
      if (w.source) base.provenance.source.originalSource = w.source;
      const activity = w.activity.trim().toLowerCase().replace(/\s+/g, "_");
      return [
        {
          ...base,
          kind: "fitness.workout",
          sport: sportCode(activity, sports, PROVIDER),
          interval: intervalFromMs(...window),
          ...(w.label ? { name: w.label } : {}),
          metrics: metricList([
            ["fitdata:distance", w.distance, "m"],
            // Oura does not say whether workout calories are active or total.
            ["oura:calories", w.calories, "kcal"],
          ]),
        },
      ];
    },
  });
}

const sleepSchema = z.looseObject({
  id: z.string().min(1),
  day: day.optional(),
  // Oura allows a null type; treat it like an omitted one.
  type: z.string().nullable().optional(),
  bedtime_start: z.string().min(1),
  bedtime_end: z.string().min(1),
  total_sleep_duration: nonNegative,
  time_in_bed: nonNegative,
  deep_sleep_duration: nonNegative,
  light_sleep_duration: nonNegative,
  rem_sleep_duration: nonNegative,
  awake_time: nonNegative,
  efficiency: nonNegative,
  latency: nonNegative,
  average_heart_rate: nonNegative,
  lowest_heart_rate: nonNegative,
  average_hrv: nonNegative,
  average_breath: nonNegative,
  sleep_phase_5_min: z
    .string()
    .regex(/^[1-4]*$/)
    .nullable()
    .optional(),
});

/**
 * Oura `/v2/usercollection/sleep` documents → `health.sleep`. A document with
 * `type: "deleted"` becomes a `core.tombstone` for the same sleep ID.
 */
export function mapOuraSleep(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_sleep",
    schema: sleepSchema,
    convert: (s, tools, original) => {
      const base = tools.base("sleep", s.id, original, ring);
      if (s.type === "deleted")
        return [
          {
            kind: "core.tombstone",
            id: base.id,
            revision: base.revision,
            targetKind: "health.sleep",
            recordedAt: base.recordedAt,
          },
        ];
      // `rest` is a detection the user rejected as not sleep.
      if (s.type === "rest") {
        tools.issue({
          code: "skipped_rejected_sleep",
          path: "/type",
          message: "Oura marks this period as falsely detected sleep.",
          severity: "warning",
        });
        return [];
      }
      const window = requireWindow(
        tools,
        parseTimestamp(s.bedtime_start),
        parseTimestamp(s.bedtime_end),
        "/bedtime_start",
      );
      if (!window) return [];
      const [startMs, endMs] = window;
      const stepMs = 5 * 60_000;
      const phases: StageInterval[] = Array.from(
        s.sleep_phase_5_min ?? "",
        (phase, i) => ({
          stage: phaseStages[phase] ?? "fitdata:unknown",
          startMs: startMs + i * stepMs,
          endMs: startMs + (i + 1) * stepMs,
        }),
      );
      const isNap =
        s.type === "late_nap"
          ? true
          : s.type === "long_sleep"
            ? false
            : undefined;
      return [
        {
          ...base,
          kind: "health.sleep",
          interval: intervalFromMs(startMs, endMs),
          ...(isNap !== undefined ? { isNap } : {}),
          stages: sleepStages(phases, startMs, endMs),
          metrics: metricList([
            ["fitdata:sleep_duration", s.total_sleep_duration, "s"],
            ["fitdata:sleep_time_in_bed", s.time_in_bed, "s"],
            ["fitdata:sleep_efficiency", s.efficiency, "%"],
            ["fitdata:sleep_deep_duration", s.deep_sleep_duration, "s"],
            ["fitdata:sleep_light_duration", s.light_sleep_duration, "s"],
            ["fitdata:sleep_rem_duration", s.rem_sleep_duration, "s"],
            ["fitdata:sleep_awake_duration", s.awake_time, "s"],
            ["fitdata:sleep_latency", s.latency, "s"],
            ["fitdata:heart_rate_mean", s.average_heart_rate, "/min"],
            ["fitdata:heart_rate_min", s.lowest_heart_rate, "/min"],
            ["fitdata:hrv_rmssd", s.average_hrv, "ms"],
            ["fitdata:respiratory_rate", s.average_breath, "/min"],
          ]),
        },
      ];
    },
  });
}

const heartRateSchema = z.looseObject({
  bpm: z.number().nonnegative(),
  timestamp: z.string().min(1),
  source: z.string().optional(),
});

/** Oura `/v2/usercollection/heartrate` samples → `core.measurement`. */
export function mapOuraHeartRate(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_heart_rate",
    schema: heartRateSchema,
    convert: (h, tools, original) => {
      const at = parseTimestamp(h.timestamp);
      if (at === undefined) {
        requireWindow(tools, undefined, undefined, "/timestamp");
        return [];
      }
      const base = tools.base(
        "heart-rate",
        `${at}-${h.source ?? "unknown"}`,
        original,
        ring,
      );
      if (h.source) base.provenance.source.originalSource = h.source;
      return [
        {
          ...base,
          kind: "core.measurement",
          metric: "fitdata:heart_rate",
          time: { kind: "instant", at: isoFromMs(at) },
          value: { kind: "quantity", value: h.bpm, unit: "/min" },
        },
      ];
    },
  });
}

const dailyActivitySchema = z.looseObject({
  id: z.string().min(1).optional(),
  day,
  score: nonNegative,
  steps: nonNegative,
  active_calories: nonNegative,
  total_calories: nonNegative,
  equivalent_walking_distance: nonNegative,
  high_activity_time: nonNegative,
  medium_activity_time: nonNegative,
  low_activity_time: nonNegative,
  sedentary_time: nonNegative,
});

/** Oura `/v2/usercollection/daily_activity` documents → day `core.summary`. */
export function mapOuraDailyActivity(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_daily_activity",
    schema: dailyActivitySchema,
    convert: (a, tools, original): WireRecord[] =>
      daySummary(
        tools.base("daily-activity", a.id ?? a.day, original, ring),
        a.day,
        [
          ["fitdata:steps", a.steps, "1"],
          ["fitdata:energy_active", a.active_calories, "kcal"],
          ["fitdata:energy_total", a.total_calories, "kcal"],
          // An estimate from movement, not a measured distance.
          [
            "oura:equivalent_walking_distance",
            a.equivalent_walking_distance,
            "m",
          ],
          ["oura:activity_score", a.score, "1"],
          ["oura:high_activity_time", a.high_activity_time, "s"],
          ["oura:medium_activity_time", a.medium_activity_time, "s"],
          ["oura:low_activity_time", a.low_activity_time, "s"],
          ["oura:sedentary_time", a.sedentary_time, "s"],
        ],
      ),
  });
}

const readinessSchema = z.looseObject({
  id: z.string().min(1).optional(),
  day,
  score: nonNegative,
  temperature_deviation: optionalNumber,
  temperature_trend_deviation: optionalNumber,
});

/** Oura `/v2/usercollection/daily_readiness` documents → day `core.summary`. */
export function mapOuraDailyReadiness(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_daily_readiness",
    schema: readinessSchema,
    convert: (r, tools, original): WireRecord[] =>
      daySummary(
        tools.base("daily-readiness", r.id ?? r.day, original, ring),
        r.day,
        [
          ["oura:readiness_score", r.score, "1"],
          // Oura reports deviations in Cel; a 1 Cel difference is 1 K.
          ["fitdata:skin_temperature_deviation", r.temperature_deviation, "K"],
          [
            "fitdata:skin_temperature_trend_deviation",
            r.temperature_trend_deviation,
            "K",
          ],
        ],
      ),
  });
}

const dailySleepSchema = z.looseObject({
  id: z.string().min(1).optional(),
  day,
  score: nonNegative,
});

/** Oura `/v2/usercollection/daily_sleep` documents → day `core.summary`. */
export function mapOuraDailySleep(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_daily_sleep",
    schema: dailySleepSchema,
    convert: (s, tools, original): WireRecord[] =>
      daySummary(
        tools.base("daily-sleep", s.id ?? s.day, original, ring),
        s.day,
        [["oura:sleep_score", s.score, "1"]],
      ),
  });
}

const dailySpo2Schema = z.looseObject({
  id: z.string().min(1).optional(),
  day,
  spo2_percentage: z
    .looseObject({ average: nonNegative })
    .nullable()
    .optional(),
  breathing_disturbance_index: nonNegative,
});

/** Oura `/v2/usercollection/daily_spo2` documents → day `core.summary`. */
export function mapOuraDailySpo2(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "oura_daily_spo2",
    schema: dailySpo2Schema,
    convert: (s, tools, original): WireRecord[] => {
      const base = tools.base("daily-spo2", s.id ?? s.day, original, ring);
      const average = s.spo2_percentage?.average;
      const metrics = metricList([
        [
          "oura:breathing_disturbance_index",
          s.breathing_disturbance_index,
          "1",
        ],
      ]);
      if (average == null && !metrics.length) return [];
      return [
        {
          ...base,
          kind: "core.summary",
          scope: { kind: "day" },
          time: { kind: "date", date: s.day },
          ...(metrics.length ? { metrics } : {}),
          ...(average != null
            ? {
                rollups: [
                  {
                    metric: "fitdata:oxygen_saturation",
                    unit: "%",
                    mean: average,
                  },
                ],
              }
            : {}),
        },
      ];
    },
  });
}
