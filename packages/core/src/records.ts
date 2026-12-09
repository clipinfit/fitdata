import { z } from "zod";
import { compareDecimal } from "./decimal.js";
import { error, inspectJson } from "./json.js";
import {
  createMetricValidator,
  type MetricRegistry,
  type MetricValidator,
  measurementMetrics,
} from "./metrics.js";
import {
  codeSchema,
  decimalSchema,
  intervalSchema,
  metricAmountSchema,
  qualifiedTotalSchema,
  quantitySchema,
  recordEnvelopeSchema,
  recordIdSchema,
  sourceReferenceSchema,
  textSchema,
  timeSchema,
  timestampSchema,
  type ValidationIssue,
  type ValidationResult,
  validateContract,
} from "./primitives.js";

export const CORE_LIMITS = {
  records: 10_000,
  samples: 100_000,
};

/** Canonical versioned definition kinds; tombstones apply only to revisioned records. */
export const VERSIONED_RECORD_KINDS: ReadonlySet<string> = new Set([
  "health.biomarker",
  "health.lab_test",
  "fitness.routine",
  "fitness.program",
  "nutrition.food",
  "nutrition.nutrient",
  "nutrition.recipe",
]);

export const valueSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("quantity"), ...quantitySchema.shape }),
  z.strictObject({ kind: z.literal("category"), code: codeSchema }),
  z.strictObject({ kind: z.literal("text"), text: z.string().max(10_000) }),
  z.strictObject({ kind: z.literal("boolean"), value: z.boolean() }),
  z.strictObject({ kind: z.literal("absent"), reason: codeSchema }),
]);

export const measurementSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("core.measurement"),
  metric: codeSchema,
  time: timeSchema,
  value: valueSchema,
  laterality: z.enum(["left", "right", "bilateral"]).optional(),
});

export const seriesSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("core.series"),
  interval: intervalSchema,
  channels: z
    .array(z.strictObject({ metric: codeSchema, unit: textSchema }))
    .min(1)
    .max(16),
  timing: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("regular"),
      periodSeconds: z.number().positive(),
    }),
    z.strictObject({
      kind: z.literal("irregular"),
      offsetsSeconds: z
        .array(z.number().nonnegative())
        .max(CORE_LIMITS.samples),
    }),
  ]),
  samples: z
    .array(z.array(z.number().nullable()).max(16))
    .min(1)
    .max(CORE_LIMITS.samples),
  resolution: z.enum(["source", "downsampled"]),
  streamId: textSchema.optional(),
  chunkIndex: z.int().nonnegative().optional(),
  chunkCount: z.int().positive().optional(),
});

export const summaryScopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("day") }),
  z.strictObject({ kind: z.literal("interval") }),
  z.strictObject({ kind: z.literal("meal"), label: textSchema }),
]);

export const rollupEntrySchema = z.strictObject({
  metric: codeSchema,
  unit: textSchema,
  mean: decimalSchema.optional(),
  min: decimalSchema.optional(),
  max: decimalSchema.optional(),
  sum: decimalSchema.optional(),
  last: decimalSchema.optional(),
  lastAt: timestampSchema.optional(),
  count: z.int().positive().optional(),
  weighting: z.enum(["samples", "time"]).optional(),
});

export const summarySchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("core.summary"),
  scope: summaryScopeSchema,
  time: timeSchema,
  metrics: z.array(metricAmountSchema).max(500).optional(),
  rollups: z.array(rollupEntrySchema).max(500).optional(),
  totals: z.array(qualifiedTotalSchema).max(500).optional(),
  completeness: z.enum(["complete", "partial", "unknown"]).optional(),
  statistic: z.enum(["sum", "minimum", "maximum", "last", "mean"]).optional(),
  weighting: z.enum(["samples", "time", "not_applicable"]).optional(),
  sampleCount: z.int().nonnegative().optional(),
  coverage: z.number().min(0).max(1).optional(),
  source: sourceReferenceSchema.optional(),
});

export const tombstoneSchema = z.strictObject({
  kind: z.literal("core.tombstone"),
  id: recordIdSchema,
  revision: z.int().positive(),
  targetKind: z
    .string()
    .regex(/^[a-z]+\.[a-z]+(?:_[a-z]+)*$/)
    .optional(),
  recordedAt: timestampSchema.optional(),
});

export const coreRecordSchema = z.discriminatedUnion("kind", [
  measurementSchema,
  seriesSchema,
  summarySchema,
  tombstoneSchema,
]);

export type CoreMeasurement = z.output<typeof measurementSchema>;
export type CoreSeries = z.output<typeof seriesSchema>;
export type CoreSummary = z.output<typeof summarySchema>;
export type CoreRollupEntry = z.output<typeof rollupEntrySchema>;
export type CoreTombstone = z.output<typeof tombstoneSchema>;
export type CoreRecord = z.output<typeof coreRecordSchema>;
export type WireCoreRecord = z.input<typeof coreRecordSchema>;

export function checkTimezone(
  zone: string | undefined,
  path: string,
  emit: (issue: ValidationIssue) => void,
) {
  if (zone === undefined) return;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    emit(
      error(
        "invalid_timezone",
        path,
        "Timezone is not recognized by this runtime.",
      ),
    );
  }
}

export function checkCoreRecord(
  r: CoreRecord,
  {
    path: p,
    emit,
    metrics,
    registry,
  }: {
    path: string;
    emit: (issue: ValidationIssue) => void;
    metrics: MetricValidator;
    registry: MetricRegistry;
  },
) {
  const add = (code: string, path: string, message: string) =>
    emit(error(code, path, message));
  switch (r.kind) {
    case "core.tombstone":
      if (
        r.targetKind !== undefined &&
        VERSIONED_RECORD_KINDS.has(r.targetKind)
      )
        add(
          "tombstone_versioned_target",
          `${p}/targetKind`,
          "Tombstones apply only to revisioned records, not versioned definitions.",
        );
      return;
    case "core.measurement":
      if (r.time.kind === "date")
        checkTimezone(r.time.timezone, `${p}/time/timezone`, emit);
      if (r.value.kind === "quantity")
        metrics.amount({ metric: r.metric, ...r.value }, `${p}/value`);
      else if (registry[r.metric] && r.value.kind !== "absent")
        add(
          "metric_value_kind",
          `${p}/value`,
          "This metric requires a quantity or an absent reason.",
        );
      return;
    case "core.series": {
      if (r.chunkCount !== undefined && r.chunkIndex === undefined)
        add(
          "series_chunk_index",
          `${p}/chunkCount`,
          "chunkCount requires chunkIndex on a chunked series.",
        );
      if (
        r.chunkIndex !== undefined &&
        r.chunkCount !== undefined &&
        r.chunkIndex >= r.chunkCount
      )
        add(
          "series_chunk_bounds",
          `${p}/chunkIndex`,
          "chunkIndex must be less than chunkCount.",
        );
      const timing = r.timing;
      const offsets =
        timing.kind === "irregular"
          ? timing.offsetsSeconds
          : r.samples.map((_, j) => j * timing.periodSeconds);
      if (offsets.length !== r.samples.length)
        add(
          "series_count",
          `${p}/timing`,
          "There must be one offset per sample.",
        );
      offsets.forEach((offset, j) => {
        if (offset > r.interval.durationSeconds)
          add(
            "series_window",
            `${p}/timing/${j}`,
            "Sample lies outside the series interval.",
          );
        const previous = offsets[j - 1];
        if (previous !== undefined && offset <= previous)
          add(
            "series_order",
            `${p}/timing/${j}`,
            "Sample offsets must increase strictly.",
          );
      });
      if (new Set(r.channels.map((c) => c.metric)).size !== r.channels.length)
        add(
          "duplicate_channel",
          `${p}/channels`,
          "Channel metrics must be unique.",
        );
      r.channels.forEach((c, j) => {
        if (registry[c.metric] && !registry[c.metric]?.units.includes(c.unit))
          add(
            "metric_unit",
            `${p}/channels/${j}`,
            "Unit is incompatible with the channel.",
          );
      });
      r.samples.forEach((row, j) => {
        if (row.length !== r.channels.length)
          add(
            "series_width",
            `${p}/samples/${j}`,
            "Sample width must equal channel count.",
          );
        row.forEach((value, k) => {
          const c = r.channels[k];
          if (value !== null && c)
            metrics.amount({ ...c, value }, `${p}/samples/${j}/${k}`);
        });
      });
      return;
    }
    case "core.summary": {
      if (r.time.kind === "date")
        checkTimezone(r.time.timezone, `${p}/time/timezone`, emit);
      if (r.scope.kind === "day" && r.time.kind !== "date")
        add(
          "day_requires_date",
          `${p}/time`,
          "A daily summary requires a source calendar date.",
        );
      if (r.scope.kind === "interval" && r.time.kind !== "interval")
        add(
          "interval_requires_interval",
          `${p}/time`,
          "An interval summary requires a time interval.",
        );
      if (r.metrics) metrics.amounts(r.metrics, `${p}/metrics`);
      if (r.rollups) {
        const seenRollups = new Set<string>();
        for (const [j, entry] of r.rollups.entries()) {
          const at = `${p}/rollups/${j}`;
          if (seenRollups.has(entry.metric))
            add(
              "duplicate_rollup",
              at,
              "A summary cannot repeat the same rollup metric.",
            );
          seenRollups.add(entry.metric);
          const statKeys = [
            ["mean", entry.mean],
            ["min", entry.min],
            ["max", entry.max],
            ["sum", entry.sum],
            ["last", entry.last],
          ] as const;
          let present = 0;
          for (const [label, value] of statKeys) {
            if (value === undefined) continue;
            present++;
            metrics.amount(
              { metric: entry.metric, value, unit: entry.unit },
              `${at}/${label}`,
            );
          }
          if (present === 0)
            add(
              "empty_rollup",
              at,
              "A rollup entry requires at least one statistic (mean, min, max, sum, or last).",
            );
          if (
            entry.min !== undefined &&
            entry.max !== undefined &&
            compareDecimal(entry.min, entry.max) > 0
          )
            add("rollup_bounds", at, "Rollup min cannot exceed max.");
          if (entry.weighting !== undefined && entry.mean === undefined)
            add(
              "rollup_weighting",
              `${at}/weighting`,
              "Rollup weighting requires a mean value.",
            );
        }
      }
      if (r.totals) {
        const seen = new Set<string>();
        for (const [j, entry] of r.totals.entries()) {
          if (seen.has(entry.definition.id))
            add(
              "duplicate_total",
              `${p}/totals/${j}`,
              "A summary cannot repeat the same definition ID.",
            );
          seen.add(entry.definition.id);
          if (entry.value.kind === "quantity") {
            const v = entry.value.value;
            if (
              typeof v === "number" &&
              Number.isInteger(v) &&
              !Number.isSafeInteger(v)
            )
              add(
                "unsafe_integer",
                `${p}/totals/${j}/value/value`,
                "Use a decimal string to preserve large integer digits.",
              );
            if (compareDecimal(v, 0) < 0)
              add(
                "negative_quantity",
                `${p}/totals/${j}/value/value`,
                "Summary total quantities cannot be negative.",
              );
          }
        }
      }
      if (r.statistic !== undefined) {
        if (
          r.weighting === undefined ||
          (r.statistic === "mean") === (r.weighting === "not_applicable")
        )
          add(
            "summary_weighting",
            p,
            "Means need a weighting method; other statistics use not_applicable.",
          );
      } else if (r.weighting !== undefined) {
        add(
          "summary_weighting",
          `${p}/weighting`,
          "Weighting requires a statistic.",
        );
      }
      if (r.sampleCount === 0)
        add(
          "empty_summary",
          p,
          "Use an absent measurement when no samples contribute.",
        );
      return;
    }
    default: {
      const exhaustive: never = r;
      return exhaustive;
    }
  }
}

export function validateCoreRecord(
  input: unknown,
  options: { additionalMetrics?: MetricRegistry } = {},
): ValidationResult<CoreRecord> {
  const preflight = inspectJson(input);
  if (preflight.length) return { ok: false, issues: preflight };
  return validateContract(coreRecordSchema, input, (record, issues) => {
    const registry = { ...options.additionalMetrics, ...measurementMetrics };
    const emit = (issue: ValidationIssue) => issues.push(issue);
    const metrics = createMetricValidator(registry, emit);
    checkCoreRecord(record, { path: "", emit, metrics, registry });
  });
}
