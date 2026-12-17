import { z } from "zod";
import type { WireRecord } from "../schema.js";
import {
  daySummary,
  intervalFromMs,
  noOutput,
  requireWindow,
  type StageInterval,
  sleepStages,
} from "./providerShared.js";
import { type MappingContext, mapBatch, metricList } from "./shared.js";

// Ultrahuman Partnership API daily metrics (`/api/partners/v1/user_data/metrics`).
// Pass each item of `data.metric_data` with the requested `date` added:
// `{ date: "2026-11-01", type: "hr", object: { ... } }`.

const PROVIDER = "ultrahuman";
const ring = { manufacturer: "Ultrahuman", deviceType: "ring" } as const;

const itemSchema = z.looseObject({
  date: z.iso.date(),
  type: z.string().min(1),
  object: z.record(z.string(), z.unknown()).optional(),
});

/** A number, or an object with a numeric `value` (both shapes occur). */
function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value !== null && typeof value === "object" && "value" in value) {
    const inner = (value as { value?: unknown }).value;
    if (typeof inner === "number" && Number.isFinite(inner)) return inner;
  }
  return undefined;
}

// 9999-12-31T23:59:59.999Z, the last instant a FitData timestamp can carry.
const MAX_EPOCH_MS = 253_402_300_799_999;

/** Unix seconds or milliseconds → milliseconds, or undefined out of range. */
function epochMs(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    return undefined;
  const ms = value < 1e12 ? value * 1000 : value;
  return ms <= MAX_EPOCH_MS ? ms : undefined;
}

/** Find the `value` of the entry with this `type` in a list of tagged objects. */
function tagged(list: unknown, type: string, field = "value") {
  if (!Array.isArray(list)) return undefined;
  for (const entry of list) {
    if (entry !== null && typeof entry === "object") {
      const e = entry as Record<string, unknown>;
      if (e.type === type) return num(e[field]);
    }
  }
  return undefined;
}

function stageCode(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const v = raw.trim().toLowerCase();
  if (v.includes("deep")) return "fitdata:deep";
  if (v.includes("rem")) return "fitdata:rem";
  if (v.includes("light")) return "fitdata:light";
  if (v.includes("awake") || v.includes("wake")) return "fitdata:awake";
  return undefined;
}

const sampleSeries: Readonly<Record<string, readonly [string, string]>> = {
  hr: ["fitdata:heart_rate", "/min"],
  hrv: ["fitdata:hrv_rmssd", "ms"],
  temp: ["fitdata:skin_temperature", "Cel"],
  spo2: ["fitdata:oxygen_saturation", "%"],
  glucose: ["fitdata:blood_glucose", "mg/dL"],
  steps: ["fitdata:steps", "1"],
};

/** Ultrahuman metric items → `health.sleep`, `core.series`, and day `core.summary`. */
export function mapUltrahumanMetrics(input: unknown, context: MappingContext) {
  return mapBatch({
    input,
    context,
    provider: PROVIDER,
    mapper: "ultrahuman_metric",
    schema: itemSchema,
    convert: (item, tools, original): WireRecord[] => {
      const o = item.object ?? {};
      const entity = `${item.type}-${item.date}`;

      // The API sends `Sleep`; accept any case.
      if (item.type.toLowerCase() === "sleep") {
        const window = requireWindow(
          tools,
          epochMs(o.bedtime_start),
          epochMs(o.bedtime_end),
          "/object/bedtime_start",
        );
        if (!window) return [];
        const [startMs, endMs] = window;
        const graph = Array.isArray(o.sleep_graph)
          ? o.sleep_graph
          : o.sleep_graph !== null &&
              typeof o.sleep_graph === "object" &&
              Array.isArray((o.sleep_graph as { data?: unknown }).data)
            ? ((o.sleep_graph as { data: unknown[] }).data ?? [])
            : [];
        const phases: StageInterval[] = graph.flatMap((raw) => {
          if (raw === null || typeof raw !== "object") return [];
          const e = raw as Record<string, unknown>;
          const stage = stageCode(e.type ?? e.stage);
          const s = epochMs(e.start);
          const end = epochMs(e.end);
          return stage && s !== undefined && end !== undefined
            ? [{ stage, startMs: s, endMs: end }]
            : [];
        });
        return [
          {
            ...tools.base("sleep", `${item.date}-${startMs}`, original, ring),
            kind: "health.sleep",
            interval: intervalFromMs(startMs, endMs),
            stages: sleepStages(phases, startMs, endMs),
            // `quick_metrics` and `sleep_stages` are lists tagged by `type`;
            // durations are in seconds.
            metrics: metricList([
              [
                "fitdata:sleep_duration",
                tagged(o.quick_metrics, "total_sleep"),
                "s",
              ],
              [
                "fitdata:sleep_time_in_bed",
                tagged(o.quick_metrics, "time_in_bed"),
                "s",
              ],
              [
                "fitdata:sleep_efficiency",
                tagged(o.quick_metrics, "sleep_efic"),
                "%",
              ],
              [
                "fitdata:sleep_deep_duration",
                tagged(o.sleep_stages, "deep_sleep", "stage_time"),
                "s",
              ],
              [
                "fitdata:sleep_light_duration",
                tagged(o.sleep_stages, "light_sleep", "stage_time"),
                "s",
              ],
              [
                "fitdata:sleep_rem_duration",
                tagged(o.sleep_stages, "rem_sleep", "stage_time"),
                "s",
              ],
              [
                "fitdata:sleep_awake_duration",
                tagged(o.sleep_stages, "awake", "stage_time"),
                "s",
              ],
            ]),
          },
        ];
      }

      const series = Object.hasOwn(sampleSeries, item.type)
        ? sampleSeries[item.type]
        : undefined;
      if (series) {
        const [metric, unit] = series;
        const seen = new Set<number>();
        const rows = (Array.isArray(o.values) ? o.values : [])
          .flatMap((raw) => {
            if (raw === null || typeof raw !== "object") return [];
            const sample = raw as { value?: unknown; timestamp?: unknown };
            const value = num(sample.value);
            const at = epochMs(sample.timestamp);
            return value !== undefined && at !== undefined
              ? [{ at, value }]
              : [];
          })
          .sort((a, b) => a.at - b.at)
          .filter((row) => !seen.has(row.at) && seen.add(row.at));
        const records: WireRecord[] = [];
        const first = rows[0];
        const last = rows[rows.length - 1];
        if (first && last)
          records.push({
            // Glucose comes from a CGM (`cgm_data` scope), not the ring.
            ...tools.base(
              entity,
              item.date,
              original,
              item.type === "glucose" ? undefined : ring,
            ),
            kind: "core.series",
            interval: intervalFromMs(first.at, last.at),
            channels: [{ metric, unit }],
            timing: {
              kind: "irregular",
              offsetsSeconds: rows.map((row) => (row.at - first.at) / 1000),
            },
            samples: rows.map((row) => [row.value]),
            resolution: "source",
          });
        // A day total is kept only when no step samples exist.
        if (item.type === "steps" && !records.length)
          records.push(
            ...daySummary(
              tools.base("steps-total", item.date, original, ring),
              item.date,
              [["fitdata:steps", num(o.total), "1"]],
            ),
          );
        return records.length
          ? records
          : noOutput(tools, "/object", "No usable samples in this item.");
      }

      const daily: Readonly<
        Record<string, readonly [string, string, number | undefined]>
      > = {
        avg_sleep_hrv: ["fitdata:hrv_rmssd", "ms", num(o.value)],
        night_rhr: [
          "fitdata:heart_rate_resting",
          "/min",
          num(o.avg) ?? num(o.value),
        ],
        recovery_index: ["ultrahuman:recovery_index", "1", num(o.value)],
        vo2_max: ["fitdata:vo2_max", "mL/min/kg", num(o.value)],
      };
      const entry = Object.hasOwn(daily, item.type)
        ? daily[item.type]
        : undefined;
      if (entry) {
        const [metric, unit, value] = entry;
        const records = daySummary(
          tools.base(entity, item.date, original, ring),
          item.date,
          [[metric, value, unit]],
        );
        return records.length
          ? records
          : noOutput(tools, "/object", "No usable value in this item.");
      }

      tools.issue({
        code: "unsupported_metric_type",
        path: "/type",
        message: `Ultrahuman metric type ${item.type} has no reviewed mapping.`,
        severity: "warning",
      });
      return [];
    },
  });
}
