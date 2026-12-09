import { z } from "zod";

export const textSchema = z.string().min(1).max(512);
export const recordIdSchema = textSchema.brand<"RecordId">();
export const subjectIdSchema = textSchema.brand<"SubjectId">();
export const timestampSchema = z.iso
  .datetime({ offset: true })
  .brand<"Timestamp">();
export const codeSchema = z
  .string()
  .regex(/^[a-z][a-z0-9.-]*:[A-Za-z0-9_.-]+$/)
  .max(256);
// Strings preserve source decimal digits. Arithmetic helpers explicitly use numbers.
export const decimalSchema = z.union([
  z.number(),
  z
    .string()
    .regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/)
    .max(100),
]);
export const quantitySchema = z.strictObject({
  value: decimalSchema,
  unit: textSchema,
});
export const referenceSchema = z.strictObject({
  id: recordIdSchema,
  revision: z.int().positive(),
});
export const intervalSchema = z.strictObject({
  start: timestampSchema,
  durationSeconds: z.number().nonnegative().max(31_536_000),
});
export const timeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("instant"), at: timestampSchema }),
  z.strictObject({ kind: z.literal("interval"), ...intervalSchema.shape }),
  z.strictObject({
    kind: z.literal("date"),
    date: z.iso.date(),
    timezone: textSchema.optional(),
  }),
]);

export const FITDATA_VERSION = "0.1.0-beta.1";
export const CORE_SCHEMA_VERSION = FITDATA_VERSION;
export const definitionReferenceSchema = z.strictObject({
  id: codeSchema,
  version: textSchema,
});
export const entityReferenceSchema = z.union([
  referenceSchema,
  definitionReferenceSchema,
]);
export const codingSchema = z.strictObject({
  system: textSchema,
  code: textSchema,
  version: textSchema.optional(),
  display: textSchema.optional(),
});
export const localizedTextSchema = z.strictObject({
  language: z.string().min(2).max(35),
  text: textSchema,
});
export const sourceReferenceSchema = z.strictObject({
  system: textSchema,
  id: textSchema,
  version: textSchema.optional(),
  retrievedAt: timestampSchema.optional(),
});
export const qualifiedQuantitySchema = z.strictObject({
  comparator: z.enum(["=", "<", "<=", ">", ">="]),
  ...quantitySchema.shape,
});

export type ValidationIssue = {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
};
export type ValidationResult<T> =
  | { ok: true; value: T; issues: ValidationIssue[] }
  | { ok: false; issues: ValidationIssue[] };

export function validateContract<T>(
  schema: z.ZodType<T>,
  input: unknown,
  check: (value: T, issues: ValidationIssue[]) => void,
): ValidationResult<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 100).map((i) => ({
        code: "invalid_shape",
        path: `/${i.path.map(String).join("/")}`,
        message: i.message,
        severity: "error",
      })),
    };
  const issues: ValidationIssue[] = [];
  check(parsed.data, issues);
  return issues.some((i) => i.severity === "error")
    ? { ok: false, issues }
    : { ok: true, value: parsed.data, issues };
}

export const deviceInfoSchema = z.strictObject({
  manufacturer: textSchema.optional(),
  model: textSchema.optional(),
  softwareVersion: textSchema.optional(),
  deviceType: textSchema.optional(),
});
export const sourceSchema = z.strictObject({
  provider: textSchema,
  externalId: textSchema.optional(),
  device: z.union([textSchema, deviceInfoSchema]).optional(),
  originalSource: textSchema.optional(),
});
export const methodSchema = z.strictObject({
  id: codeSchema,
  version: textSchema,
});
export const actorKindSchema = z.enum([
  "self",
  "human_coach",
  "ai_coach",
  "clinician",
  "system",
]);
export const confidenceSchema = z.number().min(0).max(1);
export const provenanceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("manual"),
    source: sourceSchema,
    actor: actorKindSchema.optional(),
    confidence: confidenceSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("sensor"),
    source: sourceSchema,
    actor: actorKindSchema.optional(),
    confidence: confidenceSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("imported"),
    source: sourceSchema,
    mapper: methodSchema,
    actor: actorKindSchema.optional(),
    confidence: confidenceSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("estimated"),
    source: sourceSchema,
    algorithm: methodSchema.optional(),
    actor: actorKindSchema.optional(),
    confidence: confidenceSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("derived"),
    source: sourceSchema,
    algorithm: methodSchema,
    inputs: z.array(referenceSchema).min(1).max(1000),
    actor: actorKindSchema.optional(),
    confidence: confidenceSchema.optional(),
  }),
]);
export const mediaItemSchema = z.strictObject({
  url: z
    .string()
    .regex(/^https?:\/\/\S+$/)
    .max(2048),
  kind: z.enum(["photo", "video", "audio", "document"]).optional(),
  mimeType: textSchema.optional(),
  label: textSchema.optional(),
  rightsPolicy: textSchema.optional(),
});
export const extensionsSchema = z.record(codeSchema, z.json());
export const coreLinkRelationSchema = z.enum([
  "part_of",
  "same_activity_as",
  "derived_from",
  "measured_by",
  "peer_sensor",
  "performed_from",
  "replaces",
  "triggered_by",
]);
export const linkRelationSchema = z.union([coreLinkRelationSchema, codeSchema]);
export const linkSchema = z.strictObject({
  relation: linkRelationSchema,
  target: entityReferenceSchema,
});
const sharedEnvelopeOptional = {
  subject: subjectIdSchema.optional(),
  recordedAt: timestampSchema.optional(),
  provenance: provenanceSchema.optional(),
  links: z.array(linkSchema).max(1000).optional(),
  media: z.array(mediaItemSchema).max(100).optional(),
  tags: z.array(textSchema).max(100).optional(),
  notes: z.string().max(10_000).optional(),
  extensions: extensionsSchema.optional(),
};
export const recordEnvelopeSchema = z.strictObject({
  id: recordIdSchema,
  revision: z.int().positive(),
  ...sharedEnvelopeOptional,
});
export const versionedEnvelopeSchema = z.strictObject({
  id: codeSchema,
  version: textSchema,
  ...sharedEnvelopeOptional,
});
export const metricAmountSchema = z.strictObject({
  metric: codeSchema,
  ...quantitySchema.shape,
});
export const qualifiedTotalSchema = z.strictObject({
  definition: definitionReferenceSchema,
  value: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("quantity"),
      ...qualifiedQuantitySchema.shape,
    }),
    z.strictObject({ kind: z.literal("absent"), reason: codeSchema }),
  ]),
  method: z.enum([
    "analytical",
    "label",
    "calculated",
    "estimated",
    "imported",
    "unknown",
  ]),
  source: sourceReferenceSchema.optional(),
});

export type DefinitionReference = z.output<typeof definitionReferenceSchema>;
export type QualifiedQuantity = z.output<typeof qualifiedQuantitySchema>;
export type Quantity = z.output<typeof quantitySchema>;
export type MetricAmount = z.output<typeof metricAmountSchema>;
export type QualifiedTotal = z.output<typeof qualifiedTotalSchema>;
export type RecordReference = z.output<typeof referenceSchema>;
export type EntityReference = z.output<typeof entityReferenceSchema>;
export type RecordEnvelope = z.output<typeof recordEnvelopeSchema>;
export type VersionedEnvelope = z.output<typeof versionedEnvelopeSchema>;
export type DeviceInfo = z.output<typeof deviceInfoSchema>;
export type MediaItem = z.output<typeof mediaItemSchema>;
export type ActorKind = z.output<typeof actorKindSchema>;
export type Provenance = z.output<typeof provenanceSchema>;
export type Link = z.output<typeof linkSchema>;
