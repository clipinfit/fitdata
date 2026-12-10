import type { RecordReference } from "@fitdata/core";
import type {
  FitnessTarget,
  RoutineCue,
  RoutineSegment,
  TimelineStructure,
  ZoneDefinition,
  ZoneScheme,
} from "./schema.js";

export type EvaluatedSegmentTarget =
  | { kind: "exact"; metric: string; value: number; unit: string }
  | { kind: "range"; metric: string; min: number; max: number; unit: string }
  | {
      kind: "relative";
      metric: string;
      fraction: number;
      basis?: string;
      threshold?: RecordReference;
    }
  | {
      kind: "relative_range";
      metric: string;
      minFraction: number;
      maxFraction: number;
      basis?: string;
      threshold?: RecordReference;
    }
  | {
      kind: "ramp";
      metric: string;
      value: number;
      start: number;
      end: number;
      progress: number;
      unit: string;
      interpolation: "linear" | "step";
      basis?: string;
      threshold?: RecordReference;
    }
  | {
      kind: "zone";
      metric: string;
      zoneId: string;
      label?: string;
    }
  | {
      kind: "stop_condition";
      metric: string;
      condition: string;
      value?: number;
      unit?: string;
    };

export type ResolvedThresholdTarget =
  | { kind: "exact"; value: number }
  | { kind: "range"; min: number; max: number }
  | {
      kind: "ramp";
      start: number;
      end: number;
      interpolation: "linear" | "step";
    };

/**
 * Find the active timeline segment at `atSeconds` using binary search over
 * ordered segments. Returns `undefined` outside bounds or in gaps.
 * Handles `atSeconds === structure.durationSeconds` on the final segment when
 * the final segment reaches `durationSeconds`.
 */
export function getActiveSegmentAt(
  structure: TimelineStructure,
  atSeconds: number,
): RoutineSegment | undefined {
  const { segments, durationSeconds } = structure;
  if (
    !Number.isFinite(atSeconds) ||
    atSeconds < 0 ||
    atSeconds > durationSeconds ||
    segments.length === 0
  )
    return undefined;

  if (atSeconds === durationSeconds) {
    const last = segments[segments.length - 1];
    return last && last.endSeconds === durationSeconds ? last : undefined;
  }

  let low = 0;
  let high = segments.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const segment = segments[mid];
    if (!segment) break;
    if (atSeconds < segment.startSeconds) {
      high = mid - 1;
    } else if (atSeconds >= segment.endSeconds) {
      low = mid + 1;
    } else {
      return segment;
    }
  }
  return undefined;
}

/**
 * Return cues active at `atSeconds`:
 * - Durational cues (`endSeconds` set): `atSeconds >= cue.atSeconds && atSeconds < cue.endSeconds`.
 * - Point cues (no `endSeconds`): matching `atSeconds === cue.atSeconds`, or matching `segmentId` when provided.
 */
export function getActiveCuesAt(
  structure: TimelineStructure,
  atSeconds: number,
  segmentId?: string,
): RoutineCue[] {
  const cues = structure.cues;
  if (!cues?.length || !Number.isFinite(atSeconds)) return [];
  const active: RoutineCue[] = [];
  for (const cue of cues) {
    if (cue.endSeconds !== undefined) {
      if (atSeconds >= cue.atSeconds && atSeconds < cue.endSeconds)
        active.push(cue);
    } else if (
      cue.atSeconds === atSeconds ||
      (segmentId !== undefined && cue.segmentId === segmentId)
    ) {
      active.push(cue);
    }
  }
  return active;
}

/**
 * Interpolate a ramp target at normalized `progress` (clamped to `[0, 1]`).
 * Returns `Number(target.start)` when `interpolation === "step"`.
 */
export function interpolateRampTarget(
  target: Extract<FitnessTarget, { kind: "ramp" }>,
  progress: number,
): number {
  const start = Number(target.start);
  const end = Number(target.end);
  if (target.interpolation === "step") return start;
  const clamped = Number.isNaN(progress)
    ? 0
    : Math.min(1, Math.max(0, progress));
  return start + (end - start) * clamped;
}

/** Evaluate a segment's target entry for `metric` at `atSeconds`. */
export function evaluateSegmentTargetAt(
  segment: RoutineSegment,
  metric: string,
  atSeconds: number,
): EvaluatedSegmentTarget | undefined {
  const entry = segment.targets.find((t) => t.metric === metric);
  if (!entry) return undefined;
  const { target } = entry;
  switch (target.kind) {
    case "exact":
      return {
        kind: "exact",
        metric,
        value: Number(target.value),
        unit: target.unit,
      };
    case "range":
      return {
        kind: "range",
        metric,
        min: Number(target.min),
        max: Number(target.max),
        unit: target.unit,
      };
    case "relative":
      return {
        kind: "relative",
        metric,
        fraction: target.fraction,
        ...(target.basis !== undefined ? { basis: target.basis } : {}),
        ...(target.threshold !== undefined
          ? { threshold: target.threshold }
          : {}),
      };
    case "relative_range":
      return {
        kind: "relative_range",
        metric,
        minFraction: target.minFraction,
        maxFraction: target.maxFraction,
        ...(target.basis !== undefined ? { basis: target.basis } : {}),
        ...(target.threshold !== undefined
          ? { threshold: target.threshold }
          : {}),
      };
    case "ramp": {
      const duration = segment.endSeconds - segment.startSeconds;
      const rawProgress =
        duration > 0 ? (atSeconds - segment.startSeconds) / duration : 0;
      const progress = Number.isNaN(rawProgress)
        ? 0
        : Math.min(1, Math.max(0, rawProgress));
      return {
        kind: "ramp",
        metric,
        value: interpolateRampTarget(target, progress),
        start: Number(target.start),
        end: Number(target.end),
        progress,
        unit: target.unit,
        interpolation: target.interpolation ?? "linear",
        ...(target.basis !== undefined ? { basis: target.basis } : {}),
        ...(target.threshold !== undefined
          ? { threshold: target.threshold }
          : {}),
      };
    }
    case "zone":
      return {
        kind: "zone",
        metric,
        zoneId: target.zoneId,
        ...(target.label !== undefined ? { label: target.label } : {}),
      };
    case "stop_condition":
      return {
        kind: "stop_condition",
        metric,
        condition: target.condition,
        ...(target.value !== undefined ? { value: Number(target.value) } : {}),
        ...(target.unit !== undefined ? { unit: target.unit } : {}),
      };
  }
}

/**
 * Resolve the matching zone in `scheme` for numeric `value`.
 * Non-final zones use half-open `[min, max)` bounds; the final zone uses
 * closed `[min, max]`. Omitted `min` or `max` act as open bounds.
 */
export function resolveZoneForValue(
  scheme: ZoneScheme,
  value: number,
): ZoneDefinition | undefined {
  if (!Number.isFinite(value) || scheme.zones.length === 0) return undefined;
  for (const [index, zone] of scheme.zones.entries()) {
    const isLast = index === scheme.zones.length - 1;
    const min =
      zone.min !== undefined ? Number(zone.min) : Number.NEGATIVE_INFINITY;
    const max =
      zone.max !== undefined ? Number(zone.max) : Number.POSITIVE_INFINITY;
    const aboveMin = value >= min;
    const belowMax =
      isLast || zone.max === undefined ? value <= max : value < max;
    if (aboveMin && belowMax) return zone;
  }
  return undefined;
}

/**
 * Resolve `relative`, `relative_range`, and basis/threshold-relative `ramp`
 * targets (`unit: "%"` or `"1"`) against a numeric `thresholdValue`.
 * Returns `undefined` for non-relative targets or non-finite thresholds.
 */
export function resolveTargetWithThreshold(
  target: FitnessTarget,
  thresholdValue: number,
): ResolvedThresholdTarget | undefined {
  if (!Number.isFinite(thresholdValue)) return undefined;
  if (target.kind === "relative") {
    return { kind: "exact", value: target.fraction * thresholdValue };
  }
  if (target.kind === "relative_range") {
    return {
      kind: "range",
      min: target.minFraction * thresholdValue,
      max: target.maxFraction * thresholdValue,
    };
  }
  if (target.kind === "ramp" && (target.basis || target.threshold)) {
    const scale =
      target.unit === "%" ? 0.01 : target.unit === "1" ? 1 : undefined;
    if (scale === undefined) return undefined;
    return {
      kind: "ramp",
      start: Number(target.start) * scale * thresholdValue,
      end: Number(target.end) * scale * thresholdValue,
      interpolation: target.interpolation ?? "linear",
    };
  }
  return undefined;
}
