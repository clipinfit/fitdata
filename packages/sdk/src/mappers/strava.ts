import { z } from "zod";
import { timestampSchema, type WireRecord } from "../schema.js";
import { error } from "../validate-document.js";
import {
  type MappingContext,
  mapBatch,
  metricList,
  nullableNumber,
  sourceIdSchema,
  sportCode,
} from "./shared.js";

const streamSchema = z.looseObject({
  data: z
    .array(
      z.union([
        z.number(),
        z.boolean(),
        z.tuple([z.number(), z.number()]),
        z.null(),
      ]),
    )
    .max(100_000),
  original_size: z.int().nonnegative().optional(),
  resolution: z.enum(["low", "medium", "high"]).optional(),
  series_type: z.enum(["time", "distance"]).optional(),
});
const activitySchema = z.looseObject({
  id: sourceIdSchema,
  start_date: timestampSchema,
  elapsed_time: z.int().nonnegative().max(31_536_000),
  name: z.string().optional(),
  sport_type: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  moving_time: nullableNumber,
  distance: nullableNumber,
  total_elevation_gain: nullableNumber,
  average_heartrate: nullableNumber,
  max_heartrate: nullableNumber,
  average_watts: nullableNumber,
  max_watts: nullableNumber,
  average_speed: nullableNumber,
  max_speed: nullableNumber,
  calories: nullableNumber,
  kilojoules: nullableNumber,
  device_name: z.string().nullable().optional(),
});
const inputSchema = z.strictObject({
  activity: activitySchema,
  streams: z.record(z.string(), streamSchema).optional(),
});
const sports: Readonly<Record<string, string>> = {
  Run: "fitdata:running",
  TrailRun: "fitdata:trail_running",
  Ride: "fitdata:cycling",
  VirtualRide: "fitdata:virtual_cycling",
  Swim: "fitdata:swimming",
  Walk: "fitdata:walking",
  WeightTraining: "fitdata:strength",
};
const channels: Readonly<Record<string, readonly [string, string]>> = {
  heartrate: ["fitdata:heart_rate", "/min"],
  watts: ["fitdata:power", "W"],
  cadence: ["fitdata:cadence", "/min"],
  distance: ["fitdata:distance", "m"],
  velocity_smooth: ["fitdata:speed", "m/s"],
  altitude: ["fitdata:altitude", "m"],
  temp: ["fitdata:air_temperature", "Cel"],
};

/** Offline API activity + key_by_type stream responses. Not account-export CSV. */
export function mapStravaActivities(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "strava",
    mapper: "strava_activity",
    schema: inputSchema,
    convert: ({ activity: a, streams }, tools, original) => {
      const id = String(a.id);
      const base = tools.base(
        "activity",
        id,
        original,
        a.device_name ?? undefined,
      );
      const interval = { start: a.start_date, durationSeconds: a.elapsed_time };
      const rawSport = a.sport_type ?? a.type;
      if (!rawSport)
        tools.issue(
          error(
            "missing_sport",
            "/activity/sport_type",
            "Activity has no sport_type or legacy type.",
          ),
        );
      const records: WireRecord[] = [
        {
          ...base,
          kind: "fitness.workout",
          sport: sportCode(rawSport ?? "unknown", sports, "strava"),
          interval,
          ...(a.name ? { name: a.name } : {}),
          ...(a.moving_time != null ? { movingSeconds: a.moving_time } : {}),
          metrics: metricList([
            ["fitdata:distance", a.distance, "m"],
            ["fitdata:elevation_gain", a.total_elevation_gain, "m"],
            ["fitdata:heart_rate_mean", a.average_heartrate, "/min"],
            ["fitdata:heart_rate_max", a.max_heartrate, "/min"],
            ["fitdata:power_mean", a.average_watts, "W"],
            ["fitdata:power_max", a.max_watts, "W"],
            ["fitdata:speed_mean", a.average_speed, "m/s"],
            ["fitdata:speed_max", a.max_speed, "m/s"],
            ["strava:calories", a.calories, "kcal"],
            ["fitdata:mechanical_work", a.kilojoules, "kJ"],
          ]),
        },
      ];
      if (!streams || Object.keys(streams).length === 0) return records;
      const time = streams.time;
      if (!time) {
        tools.issue(
          error(
            "missing_time_stream",
            "/streams",
            "A time stream is required; timestamps are never inferred from distance.",
          ),
        );
        return records;
      }
      const offsets = z.array(z.number().nonnegative()).safeParse(time.data);
      if (!offsets.success || offsets.data.length === 0) {
        tools.issue(
          error(
            "invalid_time_stream",
            "/streams/time",
            "Time offsets must be a nonempty numeric array.",
          ),
        );
        return records;
      }
      for (const [name, stream] of Object.entries(streams)) {
        if (name === "time") continue;
        const channel = Object.hasOwn(channels, name)
          ? channels[name]
          : undefined;
        if (!channel && name !== "latlng") {
          tools.issue({
            code: "preserved_unmapped_stream",
            path: `/streams/${name}`,
            message:
              "Stream retained in source residue; no semantic mapping yet.",
            severity: "warning",
          });
          continue;
        }
        if (
          stream.data.length !== offsets.data.length ||
          (stream.original_size !== undefined &&
            time.original_size !== undefined &&
            stream.original_size !== time.original_size) ||
          (stream.series_type !== undefined &&
            time.series_type !== undefined &&
            stream.series_type !== time.series_type) ||
          (stream.resolution !== undefined &&
            time.resolution !== undefined &&
            stream.resolution !== time.resolution)
        ) {
          tools.issue(
            error(
              "unaligned_stream",
              `/streams/${name}`,
              "Stream and time sampling metadata or lengths differ.",
            ),
          );
          continue;
        }
        const rows: Array<Array<number | null>> = [];
        for (const [i, value] of stream.data.entries()) {
          if (name === "latlng") {
            if (Array.isArray(value)) rows.push(value);
            else if (value === null) rows.push([null, null]);
            else
              tools.issue(
                error(
                  "invalid_stream_value",
                  `/streams/${name}/data/${i}`,
                  "Expected a coordinate pair or missing sample.",
                ),
              );
          } else if (typeof value === "number" || value === null)
            rows.push([value]);
          else
            tools.issue(
              error(
                "invalid_stream_value",
                `/streams/${name}/data/${i}`,
                "Expected a number or missing sample.",
              ),
            );
        }
        records.push({
          ...tools.base(`stream-${name}`, id, {
            resolution: stream.resolution ?? "unspecified",
            original_size: stream.original_size ?? stream.data.length,
          }),
          kind: "core.series",
          interval,
          channels:
            name === "latlng"
              ? [
                  { metric: "fitdata:latitude", unit: "deg" },
                  { metric: "fitdata:longitude", unit: "deg" },
                ]
              : channel
                ? [{ metric: channel[0], unit: channel[1] }]
                : [],
          timing: { kind: "irregular", offsetsSeconds: offsets.data },
          samples: rows,
          // Provider streams may already be resampled; never claim these are raw device samples.
          resolution: "downsampled",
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
