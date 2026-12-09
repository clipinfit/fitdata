import { z } from "zod";
import type { WireRecord } from "../schema.js";
import { error } from "../validate-document.js";
import {
  type MappingContext,
  mapBatch,
  metricList,
  nullableNumber,
  sportCode,
} from "./shared.js";

const isoOrEpoch = z.union([
  z.iso.datetime({ offset: true }),
  z.number().nonnegative().max(253_402_300_799_000),
]);

function toIso(v: string | number): string {
  return typeof v === "string" ? v : new Date(v).toISOString();
}
function toMs(v: string | number): number {
  return typeof v === "number" ? v : Date.parse(v);
}

const fitSessionSchema = z.looseObject({
  sport: z.string().optional(),
  sub_sport: z.string().optional(),
  start_time: isoOrEpoch,
  total_elapsed_time: z.number().nonnegative(),
  total_timer_time: nullableNumber,
  total_distance: nullableNumber,
  total_calories: nullableNumber,
  avg_heart_rate: nullableNumber,
  max_heart_rate: nullableNumber,
  avg_power: nullableNumber,
  max_power: nullableNumber,
  avg_speed: nullableNumber,
  max_speed: nullableNumber,
  total_ascent: nullableNumber,
  total_descent: nullableNumber,
  avg_cadence: nullableNumber,
});

const fitLapSchema = z.looseObject({
  start_time: isoOrEpoch.optional(),
  total_elapsed_time: nullableNumber,
  total_timer_time: nullableNumber,
  total_distance: nullableNumber,
  avg_heart_rate: nullableNumber,
  max_heart_rate: nullableNumber,
  avg_speed: nullableNumber,
  max_speed: nullableNumber,
  avg_power: nullableNumber,
  max_power: nullableNumber,
  avg_cadence: nullableNumber,
  total_cycles: nullableNumber,
});

const fitSetSchema = z.looseObject({
  start_time: isoOrEpoch.optional(),
  duration: nullableNumber,
  repetitions: nullableNumber,
  weight: nullableNumber,
  set_type: z.string().optional(),
  category: z.string().optional(),
});

const fitRecordSchema = z.looseObject({
  timestamp: isoOrEpoch,
  heart_rate: nullableNumber,
  power: nullableNumber,
  cadence: nullableNumber,
  speed: nullableNumber,
  altitude: z.number().nullable().optional(),
  position_lat: z.number().nullable().optional(),
  position_long: z.number().nullable().optional(),
  temperature: z.number().nullable().optional(),
});

const fitZoneSchema = z.looseObject({
  kind: z.enum(["heart_rate", "power"]),
  zone: z.int().positive(),
  low_value: z.number().optional(),
  high_value: z.number().optional(),
  time_in_zone: z.number().nonnegative(),
});

const fitActivitySchema = z.strictObject({
  id: z.string().min(1),
  device: z
    .strictObject({
      manufacturer: z.string().optional(),
      product: z.string().optional(),
      softwareVersion: z.string().optional(),
    })
    .optional(),
  session: fitSessionSchema,
  laps: z.array(fitLapSchema).max(5000).optional(),
  sets: z.array(fitSetSchema).max(5000).optional(),
  records: z.array(fitRecordSchema).max(100_000).optional(),
  zones: z.array(fitZoneSchema).max(100).optional(),
});

const fitSports: Readonly<Record<string, string>> = {
  running: "fitdata:running",
  cycling: "fitdata:cycling",
  swimming: "fitdata:swimming",
  walking: "fitdata:walking",
  hiking: "fitdata:hiking",
  rowing: "fitdata:rowing",
  training: "fitdata:strength",
  fitness_equipment: "fitdata:indoor_cycling",
};

const fitChannels = [
  { field: "heart_rate", metric: "fitdata:heart_rate", unit: "/min" },
  { field: "power", metric: "fitdata:power", unit: "W" },
  { field: "cadence", metric: "fitdata:cadence", unit: "/min" },
  { field: "speed", metric: "fitdata:speed", unit: "m/s" },
  { field: "altitude", metric: "fitdata:altitude", unit: "m" },
  { field: "latitude", metric: "fitdata:latitude", unit: "deg" },
  { field: "longitude", metric: "fitdata:longitude", unit: "deg" },
  { field: "temperature", metric: "fitdata:air_temperature", unit: "Cel" },
] as const;

/** Map decoded Garmin FIT activity messages (session, laps, sets, zones, records) into FitData. */
export function mapFitMessages(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: "fit",
    mapper: "fit_messages",
    schema: fitActivitySchema,
    convert: (fit, tools, original) => {
      const s = fit.session;
      const startIso = toIso(s.start_time);
      const startMs = toMs(s.start_time);
      if (!Number.isFinite(startMs)) {
        tools.issue(
          error(
            "invalid_time",
            "/session/start_time",
            "Invalid FIT session start_time.",
          ),
        );
        return [];
      }
      const interval = {
        start: startIso,
        durationSeconds: s.total_elapsed_time,
      };
      const base = tools.base(
        "fit-activity",
        fit.id,
        original,
        fit.device
          ? {
              ...(fit.device.manufacturer
                ? { manufacturer: fit.device.manufacturer }
                : {}),
              ...(fit.device.product ? { model: fit.device.product } : {}),
              ...(fit.device.softwareVersion
                ? { softwareVersion: fit.device.softwareVersion }
                : {}),
            }
          : undefined,
      );

      const segments: NonNullable<
        Extract<WireRecord, { kind: "fitness.workout" }>["segments"]
      > = [];
      for (const [index, lap] of (fit.laps ?? []).entries()) {
        const segMetrics = metricList([
          ["fitdata:distance", lap.total_distance, "m"],
          ["fitdata:heart_rate_mean", lap.avg_heart_rate, "/min"],
          ["fitdata:heart_rate_max", lap.max_heart_rate, "/min"],
          ["fitdata:speed_mean", lap.avg_speed, "m/s"],
          ["fitdata:speed_max", lap.max_speed, "m/s"],
          ["fitdata:power_mean", lap.avg_power, "W"],
          ["fitdata:power_max", lap.max_power, "W"],
          ["fitdata:cadence", lap.avg_cadence, "/min"],
        ]);
        segments.push({
          kind: "lap",
          index,
          ...(lap.start_time !== undefined && lap.total_elapsed_time != null
            ? {
                interval: {
                  start: toIso(lap.start_time),
                  durationSeconds: lap.total_elapsed_time,
                },
              }
            : {}),
          ...(lap.total_elapsed_time != null
            ? { elapsedSeconds: lap.total_elapsed_time }
            : {}),
          ...(lap.total_timer_time != null
            ? { timerSeconds: lap.total_timer_time }
            : {}),
          ...(segMetrics.length ? { metrics: segMetrics } : {}),
        });
      }
      for (const [index, set] of (fit.sets ?? []).entries()) {
        const segMetrics = metricList([
          ["fitdata:repetitions", set.repetitions, "1"],
        ]);
        segments.push({
          kind: "set",
          index,
          ...(set.duration != null ? { elapsedSeconds: set.duration } : {}),
          ...(set.category ? { exercise: { opaque: set.category } } : {}),
          ...(set.weight != null
            ? {
                load: {
                  basis: "external_total",
                  amount: { value: set.weight, unit: "kg" },
                },
              }
            : {}),
          ...(set.set_type ? { role: `fit:${set.set_type}` } : {}),
          ...(segMetrics.length ? { metrics: segMetrics } : {}),
        });
      }

      const zones = fit.zones?.map((z) => ({
        metric:
          z.kind === "heart_rate" ? "fitdata:heart_rate" : "fitdata:power",
        zone: z.zone,
        ...(z.low_value !== undefined ? { lowerBound: z.low_value } : {}),
        ...(z.high_value !== undefined ? { upperBound: z.high_value } : {}),
        unit: z.kind === "heart_rate" ? "/min" : "W",
        durationSeconds: z.time_in_zone,
      }));

      const out: WireRecord[] = [
        {
          ...base,
          kind: "fitness.workout",
          sport: sportCode(s.sport ?? "unknown", fitSports, "fit"),
          interval,
          status: "completed",
          ...(s.total_timer_time != null
            ? { movingSeconds: s.total_timer_time }
            : {}),
          metrics: metricList([
            ["fitdata:distance", s.total_distance, "m"],
            ["fitdata:energy_active", s.total_calories, "kcal"],
            ["fitdata:heart_rate_mean", s.avg_heart_rate, "/min"],
            ["fitdata:heart_rate_max", s.max_heart_rate, "/min"],
            ["fitdata:power_mean", s.avg_power, "W"],
            ["fitdata:power_max", s.max_power, "W"],
            ["fitdata:speed_mean", s.avg_speed, "m/s"],
            ["fitdata:speed_max", s.max_speed, "m/s"],
            ["fitdata:elevation_gain", s.total_ascent, "m"],
            ["fitdata:elevation_loss", s.total_descent, "m"],
            ["fitdata:cadence", s.avg_cadence, "/min"],
          ]),
          ...(segments.length ? { segments } : {}),
          ...(zones?.length ? { zones } : {}),
        },
      ];

      const rows = fit.records ?? [];
      if (rows.length) {
        const offsets: number[] = [];
        const validRows: Array<z.output<typeof fitRecordSchema>> = [];
        let lastOffset = -1;
        for (const row of rows) {
          const offset = (toMs(row.timestamp) - startMs) / 1000;
          if (
            !Number.isFinite(offset) ||
            offset < 0 ||
            offset > s.total_elapsed_time
          )
            continue;
          if (offset <= lastOffset) continue;
          lastOffset = offset;
          offsets.push(offset);
          validRows.push(row);
        }
        if (validRows.length) {
          const activeChannels: Array<{
            metric: string;
            unit: string;
            read: (r: z.output<typeof fitRecordSchema>) => number | null;
          }> = [];
          for (const c of fitChannels) {
            const read = (
              r: z.output<typeof fitRecordSchema>,
            ): number | null => {
              const raw =
                c.field === "latitude"
                  ? r.position_lat
                  : c.field === "longitude"
                    ? r.position_long
                    : r[c.field];
              return typeof raw === "number" ? raw : null;
            };
            if (validRows.some((r) => read(r) !== null))
              activeChannels.push({ metric: c.metric, unit: c.unit, read });
          }
          if (activeChannels.length) {
            out.push({
              ...tools.base("fit-series", fit.id, { count: validRows.length }),
              kind: "core.series",
              interval,
              channels: activeChannels.map(({ metric, unit }) => ({
                metric,
                unit,
              })),
              timing: { kind: "irregular", offsetsSeconds: offsets },
              samples: validRows.map((row) =>
                activeChannels.map((c) => c.read(row)),
              ),
              resolution: "source",
              links: [
                {
                  relation: "part_of",
                  target: { id: base.id, revision: context.revision },
                },
              ],
            });
          }
        }
      }
      return out;
    },
  });
}
