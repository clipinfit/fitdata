import {
  codeSchema,
  codingSchema,
  decimalSchema,
  definitionReferenceSchema,
  intervalSchema,
  localizedTextSchema,
  methodSchema,
  metricAmountSchema,
  qualifiedQuantitySchema,
  recordEnvelopeSchema,
  referenceSchema,
  sourceReferenceSchema,
  textSchema,
  timeSchema,
  versionedEnvelopeSchema,
} from "@fitdata/core";
import { z } from "zod";

export const HEALTH_SCHEMA_VERSION = "0.1.0-beta.1";

const record = {
  ...recordEnvelopeSchema.shape,
  schemaVersion: z.literal(HEALTH_SCHEMA_VERSION).optional(),
};

// Sleep

export const sleepStageSchema = z.strictObject({
  stage: codeSchema,
  offsetSeconds: z.number().nonnegative(),
  durationSeconds: z.number().positive(),
});
export const sleepSchema = z.strictObject({
  ...record,
  kind: z.literal("health.sleep"),
  interval: intervalSchema,
  isNap: z.boolean().optional(),
  stages: z.array(sleepStageSchema).max(10_000),
  metrics: z.array(metricAmountSchema).max(100),
});

// Status periods and check-ins

export const healthStatusSchema = z.strictObject({
  ...record,
  kind: z.literal("health.status"),
  statusType: codeSchema,
  start: timeSchema,
  end: timeSchema.optional(),
  certainty: z.enum(["observed", "inferred", "predicted"]).optional(),
  phase: codeSchema.optional(),
  cycleDay: z.int().positive().optional(),
  cycleLengthDays: z.int().positive().optional(),
  periodLengthDays: z.int().positive().optional(),
  fertileWindowStartDay: z.int().positive().optional(),
  fertileWindowLengthDays: z.int().positive().optional(),
  dueDate: z.iso.date().optional(),
  severity: z.number().min(0).max(10).optional(),
  bodySite: codeSchema.optional(),
});

export const checkinResponseSchema = z.strictObject({
  item: codeSchema,
  value: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("scale"),
      value: z.number(),
      min: z.number(),
      max: z.number(),
      higherIsBetter: z.boolean().optional(),
    }),
    z.strictObject({ kind: z.literal("category"), code: codeSchema }),
    z.strictObject({ kind: z.literal("boolean"), value: z.boolean() }),
    z.strictObject({ kind: z.literal("text"), text: z.string().max(2000) }),
  ]),
  durationSeconds: z.number().nonnegative().optional(),
});
export const checkinSchema = z.strictObject({
  ...record,
  kind: z.literal("health.checkin"),
  category: codeSchema,
  time: timeSchema,
  instrument: methodSchema.optional(),
  responses: z.array(checkinResponseSchema).min(1).max(200),
  score: z
    .strictObject({
      value: z.number(),
      min: z.number().optional(),
      max: z.number().optional(),
      answeredCount: z.int().positive().optional(),
      method: methodSchema.optional(),
    })
    .optional(),
});

// Laboratory definitions

const definition = {
  ...versionedEnvelopeSchema.shape,
  schemaVersion: z.literal(HEALTH_SCHEMA_VERSION).optional(),
  names: z.array(localizedTextSchema).min(1).max(100),
  aliases: z.array(localizedTextSchema).max(200),
};
export const biomarkerSchema = z.strictObject({
  ...definition,
  kind: z.literal("health.biomarker"),
  description: textSchema,
  molarMassGPerMol: z.number().positive().optional(),
});
export const externalMappingSchema = z.strictObject({
  coding: codingSchema.extend({ display: textSchema }),
  relationship: z.enum(["equivalent", "broader", "narrower", "related"]),
  review: z.strictObject({
    status: z.enum(["source_verified", "unreviewed"]),
    checkedAt: z.iso.date(),
    sources: z.array(z.url()).min(1).max(20),
  }),
});
export const labTestSchema = z.strictObject({
  ...definition,
  kind: z.literal("health.lab_test"),
  biomarker: definitionReferenceSchema,
  measurement: z.strictObject({
    property: codeSchema,
    specimens: z.array(codingSchema).min(1).max(50),
    timing: codeSchema,
    scale: z.enum(["quantitative", "ordinal", "nominal", "narrative"]),
    method: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("unspecified") }),
      z.strictObject({ kind: z.literal("specified"), code: codeSchema }),
    ]),
  }),
  resultKinds: z
    .array(z.enum(["quantity", "category", "text"]))
    .min(1)
    .max(3),
  supportedUnits: z.array(textSchema).max(100),
  preferredUnit: textSchema.optional(),
  externalMappings: z.array(externalMappingSchema).max(100),
});

// Laboratory observations

const labRecord = {
  ...record,
  source: sourceReferenceSchema.optional(),
};
export const specimenSchema = z.strictObject({
  ...labRecord,
  kind: z.literal("health.specimen"),
  type: codingSchema,
  collected: timeSchema,
  collectionMethod: codingSchema.optional(),
  bodySite: codingSchema.optional(),
});
export const rangeApplicabilityDetailSchema = z.strictObject({
  sex: z.enum(["male", "female", "all"]).optional(),
  ageMinYears: z.number().nonnegative().optional(),
  ageMaxYears: z.number().nonnegative().optional(),
  fasting: z.boolean().optional(),
  pregnancy: z.boolean().optional(),
  text: textSchema.optional(),
});
export const rangeApplicabilitySchema = z.union([
  textSchema,
  rangeApplicabilityDetailSchema,
]);
const rangeMetadata = {
  purpose: z.enum(["reference", "decision_limit", "target"]),
  sourceKind: z.enum(["laboratory", "external"]),
  source: sourceReferenceSchema,
  applicability: rangeApplicabilitySchema.optional(),
};
export const referenceRangeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("numeric"),
    ...rangeMetadata,
    low: decimalSchema.optional(),
    high: decimalSchema.optional(),
    lowInclusive: z.boolean().optional(),
    highInclusive: z.boolean().optional(),
    unit: textSchema,
  }),
  z.strictObject({
    kind: z.literal("text"),
    ...rangeMetadata,
    text: textSchema,
  }),
]);
export const labInterpretationSchema = z.enum([
  "low",
  "normal",
  "high",
  "optimal",
  "borderline",
  "critical_low",
  "critical_high",
  "abnormal",
]);
const labStatusSchema = z.enum([
  "preliminary",
  "final",
  "corrected",
  "amended",
  "cancelled",
  "entered_in_error",
]);
export const labResultSchema = z.strictObject({
  ...labRecord,
  kind: z.literal("health.lab_result"),
  test: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("identified"),
      definition: definitionReferenceSchema,
    }),
    z.strictObject({ kind: z.literal("unresolved"), label: textSchema }),
  ]),
  collected: timeSchema,
  specimen: referenceSchema.optional(),
  status: labStatusSchema,
  review: z.enum(["unreviewed", "accepted", "excluded"]),
  raw: z.strictObject({
    label: textSchema,
    value: z.string().max(512),
    unit: textSchema.optional(),
    reference: textSchema.optional(),
  }),
  value: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("quantity"),
      ...qualifiedQuantitySchema.shape,
    }),
    z.strictObject({ kind: z.literal("category"), coding: codingSchema }),
    z.strictObject({ kind: z.literal("text"), text: textSchema }),
    z.strictObject({ kind: z.literal("absent"), reason: codeSchema }),
  ]),
  normalized: qualifiedQuantitySchema.optional(),
  interpretation: labInterpretationSchema.optional(),
  matching: z
    .strictObject({
      method: z.enum([
        "catalog_alias",
        "loinc_code",
        "llm_direct",
        "manual",
        "unmatched",
      ]),
      confidence: z.number().min(0).max(1).optional(),
    })
    .optional(),
  pageNumber: z.int().positive().optional(),
  referenceRanges: z.array(referenceRangeSchema).max(100),
});
export const labReportSchema = z.strictObject({
  ...labRecord,
  kind: z.literal("health.lab_report"),
  laboratory: z
    .strictObject({ id: textSchema, name: textSchema.optional() })
    .optional(),
  issued: timeSchema.optional(),
  received: timeSchema.optional(),
  status: labStatusSchema,
  results: z.array(referenceSchema).max(10_000),
  specimens: z.array(referenceSchema).max(1000),
  panels: z
    .array(
      z.strictObject({
        id: textSchema,
        name: textSchema,
        results: z.array(referenceSchema).max(10_000),
      }),
    )
    .max(1000)
    .optional(),
});

export const healthRecordSchema = z.discriminatedUnion("kind", [
  sleepSchema,
  healthStatusSchema,
  checkinSchema,
  biomarkerSchema,
  labTestSchema,
  specimenSchema,
  labResultSchema,
  labReportSchema,
]);

export type SleepStage = z.output<typeof sleepStageSchema>;
export type Sleep = z.output<typeof sleepSchema>;
export type HealthStatus = z.output<typeof healthStatusSchema>;
export type CheckinResponse = z.output<typeof checkinResponseSchema>;
export type Checkin = z.output<typeof checkinSchema>;
export type Biomarker = z.output<typeof biomarkerSchema>;
export type LabTest = z.output<typeof labTestSchema>;
export type Specimen = z.output<typeof specimenSchema>;
export type LabResult = z.output<typeof labResultSchema>;
export type LabReport = z.output<typeof labReportSchema>;
export type HealthRecord = z.output<typeof healthRecordSchema>;
export type WireHealthRecord = z.input<typeof healthRecordSchema>;
export type RangeApplicabilityDetail = z.output<
  typeof rangeApplicabilityDetailSchema
>;
export type LabInterpretation = z.output<typeof labInterpretationSchema>;
