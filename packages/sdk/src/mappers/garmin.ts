import { z } from "zod";
import type { WireRecord } from "../schema.js";
import { error } from "../validate-document.js";
import {
  type MappingContext,
  mapBatch,
  metricList,
  nullableNumber,
  sourceIdSchema,
  sportCode,
} from "./shared.js";

const epochSeconds = z.number().nonnegative().max(253_402_300_799);
const duration = z.number().nonnegative().max(31_536_000);
const summarySchema = z.looseObject({
  activityId: sourceIdSchema.optional(),
  summaryId: z.string().min(1).optional(),
  activityType: z.string().min(1),
  activityName: z.string().optional(),
  startTimeInSeconds: epochSeconds,
  durationInSeconds: duration,
  elapsedDurationInSeconds: duration.optional(),
  movingDurationInSeconds: duration.optional(),
  startTimeOffsetInSeconds: z.number().optional(),
  deviceName: z.string().optional(),
  distanceInMeters: nullableNumber,
  activeKilocalories: nullableNumber,
  steps: nullableNumber,
  averageHeartRateInBeatsPerMinute: nullableNumber,
  maxHeartRateInBeatsPerMinute: nullableNumber,
  averagePowerInWatts: nullableNumber,
  maxPowerInWatts: nullableNumber,
  averageSpeedInMetersPerSecond: nullableNumber,
  totalElevationGainInMeters: nullableNumber,
});
const sampleSchema = z.looseObject({
  startTimeInSeconds: epochSeconds,
  heartRate: nullableNumber,
  speedMetersPerSecond: nullableNumber,
  stepsPerMinute: nullableNumber,
  powerInWatts: nullableNumber,
  elevationInMeters: z.number().nullable().optional(),
  latitudeInDegree: z.number().nullable().optional(),
  longitudeInDegree: z.number().nullable().optional(),
  airTemperatureCelcius: z.number().nullable().optional(),
});
const detailsSchema = z.looseObject({
  activityId: sourceIdSchema.optional(),
  summary: summarySchema,
  samples: z.array(sampleSchema).max(100_000).optional(),
});
const inputSchema = z.union([
  detailsSchema.transform((d) => ({
    activityId: d.activityId,
    summary: d.summary,
    samples: d.samples ?? [],
  })),
  summarySchema
    .refine(
      (s) => !("summary" in s),
      "A details payload must have a valid summary and samples.",
    )
    .transform((summary) => ({
      activityId: summary.activityId,
      summary,
      samples: [],
    })),
]);
const sports: Readonly<Record<string, string>> = {
  RUNNING: "fitdata:running",
  CYCLING: "fitdata:cycling",
  WALKING: "fitdata:walking",
  LAP_SWIMMING: "fitdata:swimming",
  STRENGTH_TRAINING: "fitdata:strength",
};
const samples = [
  { field: "heartRate", metric: "fitdata:heart_rate", unit: "/min" },
  { field: "speedMetersPerSecond", metric: "fitdata:speed", unit: "m/s" },
  { field: "stepsPerMinute", metric: "fitdata:cadence", unit: "/min" },
  { field: "powerInWatts", metric: "fitdata:power", unit: "W" },
  { field: "elevationInMeters", metric: "fitdata:altitude", unit: "m" },
  { field: "latitudeInDegree", metric: "fitdata:latitude", unit: "deg" },
  { field: "longitudeInDegree", metric: "fitdata:longitude", unit: "deg" },
  {
    field: "airTemperatureCelcius",
    metric: "fitdata:air_temperature",
    unit: "Cel",
  },
] satisfies Array<{
  field: keyof z.output<typeof sampleSchema>;
  metric: string;
  unit: string;
}>;

/** Local Convex Wearables payload dialect: activity summaries or activity details. */
export function mapGarminActivities(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "garmin",
    mapper: "garmin_activity",
    schema: inputSchema,
    convert: (value, tools, original) => {
      const a = value.summary;
      const externalId = value.activityId ?? a.activityId ?? a.summaryId;
      if (externalId === undefined) {
        tools.issue(
          error(
            "missing_source_id",
            "",
            "Garmin activity needs activityId or summaryId.",
          ),
        );
        return [];
      }
      if (
        value.activityId !== undefined &&
        a.activityId !== undefined &&
        String(value.activityId) !== String(a.activityId)
      ) {
        tools.issue(
          error(
            "conflicting_source_id",
            "",
            "Envelope and summary activity IDs disagree.",
          ),
        );
        return [];
      }
      const id = String(externalId);
      const base = tools.base("activity", id, original, a.deviceName);
      const elapsed = a.elapsedDurationInSeconds ?? a.durationInSeconds;
      if (a.elapsedDurationInSeconds === undefined)
        tools.issue({
          code: "duration_assumption",
          path: "/durationInSeconds",
          message:
            "Source duration used as elapsed window; verify this feed's duration semantics with a real export.",
          severity: "warning",
        });
      const interval = {
        start: new Date(a.startTimeInSeconds * 1000).toISOString(),
        durationSeconds: elapsed,
      };
      const records: WireRecord[] = [
        {
          ...base,
          kind: "fitness.workout",
          sport: sportCode(a.activityType, sports, "garmin"),
          interval,
          ...(a.activityName ? { name: a.activityName } : {}),
          ...(a.movingDurationInSeconds !== undefined
            ? { movingSeconds: a.movingDurationInSeconds }
            : {}),
          metrics: metricList([
            ["fitdata:distance", a.distanceInMeters, "m"],
            ["fitdata:steps", a.steps, "1"],
            ["fitdata:energy_active", a.activeKilocalories, "kcal"],
            [
              "fitdata:heart_rate_mean",
              a.averageHeartRateInBeatsPerMinute,
              "/min",
            ],
            ["fitdata:heart_rate_max", a.maxHeartRateInBeatsPerMinute, "/min"],
            ["fitdata:power_mean", a.averagePowerInWatts, "W"],
            ["fitdata:power_max", a.maxPowerInWatts, "W"],
            ["fitdata:speed_mean", a.averageSpeedInMetersPerSecond, "m/s"],
            ["fitdata:elevation_gain", a.totalElevationGainInMeters, "m"],
          ]),
        },
      ];
      const rows = value.samples;
      if (!rows.length) return records;
      for (const c of samples) {
        if (!rows.some((row) => typeof row[c.field] === "number")) continue;
        records.push({
          ...tools.base(`stream-${c.field}`, id, { sourceField: c.field }),
          kind: "core.series",
          interval,
          channels: [{ metric: c.metric, unit: c.unit }],
          timing: {
            kind: "irregular",
            offsetsSeconds: rows.map(
              (row) => row.startTimeInSeconds - a.startTimeInSeconds,
            ),
          },
          samples: rows.map((row) => {
            const value = row[c.field];
            return [typeof value === "number" ? value : null];
          }),
          resolution: "source",
          links: [
            {
              relation: "part_of",
              target: { id: base.id, revision: context.revision },
            },
          ],
        });
      }
      return records;
    },
  });
}

const dailySchema = z.looseObject({
  summaryId: z.string().min(1),
  calendarDate: z.iso.date(),
  startTimeInSeconds: epochSeconds,
  durationInSeconds: duration,
  steps: nullableNumber,
  distanceInMeters: nullableNumber,
  activeKilocalories: nullableNumber,
  bmrKilocalories: nullableNumber,
  averageHeartRateInBeatsPerMinute: nullableNumber,
  restingHeartRateInBeatsPerMinute: nullableNumber,
});
export function mapGarminDailies(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "garmin",
    mapper: "garmin_daily",
    schema: dailySchema,
    convert: (d, tools, original) => [
      {
        ...tools.base("daily", d.summaryId, original),
        kind: "core.summary",
        scope: { kind: "day" },
        time: { kind: "date", date: d.calendarDate },
        // Do not invent an IANA timezone, or total energy when only active energy exists.
        metrics: metricList([
          ["fitdata:steps", d.steps, "1"],
          ["fitdata:distance", d.distanceInMeters, "m"],
          ["fitdata:energy_active", d.activeKilocalories, "kcal"],
          ["fitdata:energy_basal", d.bmrKilocalories, "kcal"],
          [
            "fitdata:heart_rate_mean",
            d.averageHeartRateInBeatsPerMinute,
            "/min",
          ],
          [
            "fitdata:heart_rate_resting",
            d.restingHeartRateInBeatsPerMinute,
            "/min",
          ],
        ]),
      },
    ],
  });
}
