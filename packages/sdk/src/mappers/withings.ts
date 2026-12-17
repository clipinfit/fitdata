import { z } from "zod";
import type { WireRecord } from "../schema.js";
import { error } from "../validate-document.js";
import {
  daySummary,
  intervalFromMs,
  isoFromMs,
  nonNegative,
  requireWindow,
  type StageInterval,
  sleepStages,
} from "./providerShared.js";
import {
  type MappingContext,
  type MappingTools,
  mapBatch,
  metricList,
  sportCode,
} from "./shared.js";

// Withings Public Health API (https://developer.withings.com/api-reference).
// Type codes follow the Withings OpenAPI reference.

const PROVIDER = "withings";
const unixSeconds = z.int().nonnegative().max(253_402_300_799);

/**
 * Withings encodes a measure as an integer and a base-10 exponent. Return the
 * exact decimal string, so 72300 × 10^-3 becomes "72.3" with no float error.
 */
export function withingsDecimal(value: number, exponent: number): string {
  const negative = value < 0;
  let digits = Math.abs(value).toString();
  if (exponent >= 0) {
    const whole = digits === "0" ? "0" : digits + "0".repeat(exponent);
    return negative && whole !== "0" ? `-${whole}` : whole;
  }
  const places = -exponent;
  digits = digits.padStart(places + 1, "0");
  const whole = digits
    .slice(0, digits.length - places)
    .replace(/^0+(?=\d)/, "");
  const fraction = digits.slice(digits.length - places).replace(/0+$/, "");
  const text = fraction ? `${whole}.${fraction}` : whole;
  return negative && text !== "0" ? `-${text}` : text;
}

/**
 * Withings `elevation` is the number of floors climbed. A negative count is
 * not valid, so it is reported and dropped.
 */
function floorsClimbed(
  value: number | null | undefined,
  tools: MappingTools,
  path: string,
) {
  if (value == null) return undefined;
  if (value >= 0) return value;
  tools.issue({
    code: "invalid_value",
    path,
    message: "Withings elevation (floors climbed) cannot be negative.",
    severity: "warning",
  });
  return undefined;
}

// getmeas `meastype` → [metric, unit]. Types left out are reported, not guessed:
// 12 is a generic temperature that can be environmental, and 76 is total muscle
// mass rather than skeletal muscle mass.
const measureTypes: Readonly<Record<number, readonly [string, string]>> = {
  1: ["fitdata:body_mass", "kg"],
  4: ["fitdata:height", "m"],
  5: ["fitdata:lean_body_mass", "kg"],
  6: ["fitdata:body_fat", "%"],
  8: ["fitdata:body_fat_mass", "kg"],
  9: ["fitdata:blood_pressure_diastolic", "mm[Hg]"],
  10: ["fitdata:blood_pressure_systolic", "mm[Hg]"],
  11: ["fitdata:heart_rate", "/min"],
  54: ["fitdata:oxygen_saturation", "%"],
  71: ["fitdata:body_temperature", "Cel"],
  73: ["fitdata:skin_temperature", "Cel"],
  76: ["withings:muscle_mass", "kg"],
  77: ["fitdata:body_water_mass", "kg"],
  88: ["fitdata:bone_mass", "kg"],
  91: ["fitdata:pulse_wave_velocity", "m/s"],
  123: ["fitdata:vo2_max", "mL/min/kg"],
  155: ["withings:cardiovascular_age", "a"],
  170: ["withings:visceral_fat", "1"],
  227: ["withings:metabolic_age", "a"],
};

const measureGroupSchema = z.looseObject({
  grpid: z.int(),
  date: unixSeconds,
  category: z.int().optional(),
  deviceid: z.string().nullable().optional(),
  measures: z
    .array(
      z.looseObject({
        value: z.int(),
        type: z.int(),
        // Real exponents are small; the bound keeps decoding cheap.
        unit: z.int().min(-30).max(30),
      }),
    )
    .max(500),
});

/** Withings `measure?action=getmeas` measure groups → `core.measurement`. */
export function mapWithingsMeasureGroups(
  input: unknown,
  context: MappingContext,
) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "withings_measure_group",
    schema: measureGroupSchema,
    convert: (g, tools, original): WireRecord[] => {
      // Category 2 is a user objective, not a measurement.
      if (g.category !== undefined && g.category !== 1) {
        tools.issue({
          code: "skipped_objective",
          path: "/category",
          message: "Withings user objectives are not measurements.",
          severity: "warning",
        });
        return [];
      }
      const records: WireRecord[] = [];
      g.measures.forEach((m, i) => {
        const definition = measureTypes[m.type];
        if (!definition) {
          tools.issue({
            code: "unsupported_measure_type",
            path: `/measures/${i}/type`,
            message: `Withings measure type ${m.type} has no reviewed mapping.`,
            severity: "warning",
          });
          return;
        }
        const [metric, unit] = definition;
        records.push({
          ...tools.base(
            "measure",
            `${g.grpid}-${m.type}`,
            original,
            g.deviceid
              ? { manufacturer: "Withings", model: g.deviceid }
              : undefined,
          ),
          kind: "core.measurement",
          metric,
          time: { kind: "instant", at: isoFromMs(g.date * 1000) },
          value: {
            kind: "quantity",
            value: withingsDecimal(m.value, m.unit),
            unit,
          },
        });
      });
      return records;
    },
  });
}

// getworkouts `category` → FitData sport. Other categories keep a
// `withings:category_<n>` code.
const sports: Readonly<Record<string, string>> = {
  "1": "fitdata:walking",
  "2": "fitdata:running",
  "5": "fitdata:cycling",
  "6": "fitdata:cycling",
  "7": "fitdata:swimming",
  "16": "fitdata:strength",
  "19": "fitdata:pilates",
  "28": "fitdata:yoga",
  "36": "fitdata:other",
  "187": "fitdata:rowing",
  "306": "fitdata:walking",
  "307": "fitdata:running",
  "308": "fitdata:indoor_cycling",
  "547": "fitdata:indoor_cycling",
  "550": "fitdata:hiit",
  "552": "fitdata:mobility",
};

const workoutSchema = z.looseObject({
  id: z.union([z.int().nonnegative(), z.string().min(1)]),
  category: z.int(),
  startdate: unixSeconds,
  enddate: unixSeconds,
  deviceid: z.string().nullable().optional(),
  data: z
    .looseObject({
      calories: nonNegative,
      distance: nonNegative,
      steps: nonNegative,
      elevation: z.number().nullable().optional(),
      effduration: nonNegative,
      hr_average: nonNegative,
      hr_min: nonNegative,
      hr_max: nonNegative,
    })
    .optional(),
});

/** Withings `measure?action=getworkouts` series → `fitness.workout`. */
export function mapWithingsWorkouts(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "withings_workout",
    schema: workoutSchema,
    convert: (w, tools, original): WireRecord[] => {
      // Category 128 marks "no activity", not a workout.
      if (w.category === 128) return [];
      const window = requireWindow(
        tools,
        w.startdate * 1000,
        w.enddate * 1000,
        "/startdate",
      );
      if (!window) return [];
      const d = w.data ?? {};
      return [
        {
          ...tools.base(
            "workout",
            String(w.id),
            original,
            w.deviceid
              ? { manufacturer: "Withings", model: w.deviceid }
              : undefined,
          ),
          kind: "fitness.workout",
          sport: sportCode(String(w.category), sports, PROVIDER).replace(
            /^withings:(\d+)$/,
            "withings:category_$1",
          ),
          interval: intervalFromMs(...window),
          ...(d.effduration != null ? { movingSeconds: d.effduration } : {}),
          metrics: metricList([
            ["fitdata:distance", d.distance, "m"],
            ["fitdata:steps", d.steps, "1"],
            // Withings documents workout calories as active energy.
            ["fitdata:energy_active", d.calories, "kcal"],
            [
              "fitdata:floors_climbed",
              floorsClimbed(d.elevation, tools, "/data/elevation"),
              "1",
            ],
            ["fitdata:heart_rate_min", d.hr_min, "/min"],
            ["fitdata:heart_rate_mean", d.hr_average, "/min"],
            ["fitdata:heart_rate_max", d.hr_max, "/min"],
          ]),
        },
      ];
    },
  });
}

// Sleep v2 `get` states. 4 and 5 are sleep without stage detail; 15 is awake.
const sleepStates: Readonly<Record<number, string>> = {
  0: "fitdata:awake",
  1: "fitdata:light",
  2: "fitdata:deep",
  3: "fitdata:rem",
  4: "fitdata:asleep_unspecified",
  5: "fitdata:asleep_unspecified",
  15: "fitdata:awake",
};

const sleepInputSchema = z.strictObject({
  summary: z.looseObject({
    id: z.union([z.int().nonnegative(), z.string().min(1)]).optional(),
    startdate: unixSeconds,
    enddate: unixSeconds,
    data: z
      .looseObject({
        total_sleep_time: nonNegative,
        total_timeinbed: nonNegative,
        sleep_efficiency: z.number().min(0).max(1).nullable().optional(),
        deepsleepduration: nonNegative,
        lightsleepduration: nonNegative,
        remsleepduration: nonNegative,
        wakeupduration: nonNegative,
        sleep_latency: nonNegative,
        hr_average: nonNegative,
        hr_min: nonNegative,
        rr_average: nonNegative,
        sleep_score: nonNegative,
        breathing_disturbances_intensity: nonNegative,
      })
      .optional(),
  }),
  /** Optional `sleep?action=get` segments for the same night. */
  segments: z
    .array(
      z.looseObject({
        startdate: unixSeconds,
        enddate: unixSeconds,
        state: z.int(),
      }),
    )
    .max(10_000)
    .optional(),
});

/** Withings sleep `getsummary` items, with optional `get` segments → `health.sleep`. */
export function mapWithingsSleep(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "withings_sleep",
    schema: sleepInputSchema,
    convert: ({ summary: s, segments }, tools, original): WireRecord[] => {
      const window = requireWindow(
        tools,
        s.startdate * 1000,
        s.enddate * 1000,
        "/summary/startdate",
      );
      if (!window) return [];
      const unknownStates = new Set<number>();
      const phases: StageInterval[] = (segments ?? []).flatMap((seg) => {
        const stage = sleepStates[seg.state];
        if (!stage) {
          unknownStates.add(seg.state);
          return [];
        }
        return [
          { stage, startMs: seg.startdate * 1000, endMs: seg.enddate * 1000 },
        ];
      });
      for (const state of unknownStates)
        tools.issue({
          code: "unsupported_sleep_state",
          path: "/segments",
          message: `Withings sleep state ${state} has no reviewed mapping; the gap stays visible.`,
          severity: "warning",
        });
      const d = s.data ?? {};
      const id =
        s.id !== undefined ? String(s.id) : `${s.startdate}-${s.enddate}`;
      return [
        {
          ...tools.base("sleep", id, original),
          kind: "health.sleep",
          interval: intervalFromMs(...window),
          stages: sleepStages(phases, ...window),
          metrics: metricList([
            ["fitdata:sleep_duration", d.total_sleep_time, "s"],
            ["fitdata:sleep_time_in_bed", d.total_timeinbed, "s"],
            // Withings reports efficiency as a 0–1 ratio.
            [
              "fitdata:sleep_efficiency",
              d.sleep_efficiency != null ? d.sleep_efficiency * 100 : undefined,
              "%",
            ],
            ["fitdata:sleep_deep_duration", d.deepsleepduration, "s"],
            ["fitdata:sleep_light_duration", d.lightsleepduration, "s"],
            ["fitdata:sleep_rem_duration", d.remsleepduration, "s"],
            ["fitdata:sleep_awake_duration", d.wakeupduration, "s"],
            ["fitdata:sleep_latency", d.sleep_latency, "s"],
            ["fitdata:heart_rate_mean", d.hr_average, "/min"],
            ["fitdata:heart_rate_min", d.hr_min, "/min"],
            ["fitdata:respiratory_rate", d.rr_average, "/min"],
            ["withings:sleep_score", d.sleep_score, "1"],
            [
              "withings:breathing_disturbances_intensity",
              d.breathing_disturbances_intensity,
              "1",
            ],
          ]),
        },
      ];
    },
  });
}

const activitySchema = z.looseObject({
  date: z.iso.date(),
  brand: z.int().optional(),
  steps: nonNegative,
  distance: nonNegative,
  elevation: z.number().nullable().optional(),
  calories: nonNegative,
  totalcalories: nonNegative,
  soft: nonNegative,
  moderate: nonNegative,
  intense: nonNegative,
  hr_average: nonNegative,
  hr_min: nonNegative,
  hr_max: nonNegative,
});

/** Withings `measure?action=getactivity` days → day `core.summary`. */
export function mapWithingsActivity(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "withings_activity",
    schema: activitySchema,
    convert: (a, tools, original): WireRecord[] => {
      const base = tools.base("activity", a.date, original);
      // Brand 18 rows are relayed from another platform, such as Health Connect.
      if (a.brand === 18) {
        base.provenance.source.originalSource = "withings:external";
        tools.issue({
          code: "relayed_source",
          path: "/brand",
          message:
            "This day was relayed to Withings from another platform; check for duplicates.",
          severity: "warning",
        });
      }
      const records = daySummary(base, a.date, [
        ["fitdata:steps", a.steps, "1"],
        ["fitdata:distance", a.distance, "m"],
        [
          "fitdata:floors_climbed",
          floorsClimbed(a.elevation, tools, "/elevation"),
          "1",
        ],
        ["fitdata:energy_active", a.calories, "kcal"],
        ["fitdata:energy_total", a.totalcalories, "kcal"],
        ["fitdata:heart_rate_min", a.hr_min, "/min"],
        ["fitdata:heart_rate_mean", a.hr_average, "/min"],
        ["fitdata:heart_rate_max", a.hr_max, "/min"],
        ["withings:soft_activity_time", a.soft, "s"],
        ["withings:moderate_activity_time", a.moderate, "s"],
        ["withings:intense_activity_time", a.intense, "s"],
      ]);
      if (!records.length)
        tools.issue(
          error(
            "no_mapped_values",
            "",
            "This Withings activity day has no values.",
          ),
        );
      return records;
    },
  });
}
