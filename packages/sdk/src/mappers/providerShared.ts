import { z } from "zod";
import type { MetricAmount, WireRecord } from "../schema.js";
import { error } from "../validate-document.js";
import { type MappingTools, metricList } from "./shared.js";

// Helpers shared by the cloud provider DTO mappers (Oura, Ultrahuman, Google
// Health, Withings). They keep source time, sleep stage, and daily summary
// handling identical across providers.

export const finiteNumber = z.number().refine(Number.isFinite);
export const optionalNumber = finiteNumber.nullable().optional();
export const nonNegative = z.number().nonnegative().nullable().optional();

/** Parse an ISO 8601 timestamp with an offset, or return undefined. */
export function parseTimestamp(value: string | null | undefined) {
  if (!value) return undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
}

export const isoFromMs = (ms: number) => new Date(ms).toISOString();

export function intervalFromMs(startMs: number, endMs: number) {
  return {
    start: isoFromMs(startMs),
    durationSeconds: (endMs - startMs) / 1000,
  };
}

/** Reject an item whose window is missing or inverted. */
export function requireWindow(
  tools: MappingTools,
  startMs: number | undefined,
  endMs: number | undefined,
  path: string,
): [number, number] | undefined {
  if (startMs === undefined || endMs === undefined || endMs <= startMs) {
    tools.issue(
      error(
        "invalid_interval",
        path,
        "A valid start time before the end time is required.",
      ),
    );
    return undefined;
  }
  return [startMs, endMs];
}

export type StageInterval = { stage: string; startMs: number; endMs: number };

/**
 * Convert stage intervals to FitData sleep stages. Adjacent intervals with the
 * same stage are merged; intervals outside the session are dropped; gaps stay
 * visible.
 */
export function sleepStages(
  intervals: StageInterval[],
  sessionStartMs: number,
  sessionEndMs: number,
) {
  const merged: StageInterval[] = [];
  for (const interval of [...intervals].sort((a, b) => a.startMs - b.startMs)) {
    const startMs = Math.max(interval.startMs, sessionStartMs);
    const endMs = Math.min(interval.endMs, sessionEndMs);
    if (endMs <= startMs) continue;
    const previous = merged[merged.length - 1];
    if (
      previous &&
      previous.stage === interval.stage &&
      previous.endMs === startMs
    )
      previous.endMs = endMs;
    else merged.push({ stage: interval.stage, startMs, endMs });
  }
  return merged.map((s) => ({
    stage: s.stage,
    offsetSeconds: (s.startMs - sessionStartMs) / 1000,
    durationSeconds: (s.endMs - s.startMs) / 1000,
  }));
}

/**
 * One `core.summary` for a provider's calendar day. The provider's day is
 * local to the user; the mapper does not invent a timezone.
 */
export function daySummary(
  base: ReturnType<MappingTools["base"]>,
  date: string,
  fields: Parameters<typeof metricList>[0],
): WireRecord[] {
  const metrics: MetricAmount[] = metricList(fields);
  if (!metrics.length) return [];
  return [
    {
      ...base,
      kind: "core.summary",
      scope: { kind: "day" },
      time: { kind: "date", date },
      metrics,
    },
  ];
}

export function noOutput(tools: MappingTools, path: string, message: string) {
  tools.issue({ code: "no_mapped_values", path, message, severity: "warning" });
  return [];
}
