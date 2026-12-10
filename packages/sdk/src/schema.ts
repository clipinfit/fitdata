import {
  CORE_LIMITS,
  codeSchema,
  entityReferenceSchema,
  JSON_LIMITS,
  measurementSchema,
  seriesSchema,
  subjectIdSchema,
  summarySchema,
  textSchema as text,
  tombstoneSchema,
} from "@fitdata/core";
import {
  fitnessAssignmentSchema,
  fitnessProfileSchema,
  fitnessProgramSchema,
  fitnessRoutineSchema,
  fitnessThresholdSchema,
  fitnessWorkoutSchema,
} from "@fitdata/fitness";
import {
  biomarkerSchema,
  checkinSchema,
  healthStatusSchema,
  labReportSchema,
  labResultSchema,
  labTestSchema,
  sleepSchema,
  specimenSchema,
} from "@fitdata/health";
import {
  foodSchema,
  intakeSchema,
  mealSchema,
  nutrientSchema,
  nutritionGoalSchema,
  nutritionProfileSchema,
  recipeSchema,
} from "@fitdata/nutrition";
import { z } from "zod";

export const FORMAT_VERSION = "0.1.0-beta.2";
/** Wire format versions accepted by this SDK reader. */
export const SUPPORTED_FORMAT_VERSIONS = [
  "0.1.0-beta.1",
  FORMAT_VERSION,
] as const;
const supportedVersionSchema = z.enum(SUPPORTED_FORMAT_VERSIONS);
export const LIMITS = {
  ...CORE_LIMITS,
  ...JSON_LIMITS,
};

export {
  codeSchema,
  decimalSchema,
  definitionReferenceSchema,
  entityReferenceSchema,
  intervalSchema,
  metricAmountSchema,
  provenanceSchema,
  quantitySchema,
  recordIdSchema,
  referenceSchema,
  subjectIdSchema,
  timeSchema,
  timestampSchema,
  valueSchema,
} from "@fitdata/core";

export const recordSchema = z.discriminatedUnion("kind", [
  measurementSchema,
  seriesSchema,
  summarySchema,
  tombstoneSchema,
  sleepSchema,
  healthStatusSchema,
  checkinSchema,
  biomarkerSchema,
  labTestSchema,
  specimenSchema,
  labResultSchema,
  labReportSchema,
  fitnessRoutineSchema,
  fitnessWorkoutSchema,
  fitnessThresholdSchema,
  fitnessProgramSchema,
  fitnessAssignmentSchema,
  fitnessProfileSchema,
  foodSchema,
  nutrientSchema,
  intakeSchema,
  mealSchema,
  nutritionGoalSchema,
  recipeSchema,
  nutritionProfileSchema,
]);

export const domainVersionsSchema = z.strictObject({
  core: supportedVersionSchema.optional(),
  health: supportedVersionSchema.optional(),
  fitness: supportedVersionSchema.optional(),
  nutrition: supportedVersionSchema.optional(),
});

export const documentHeaderSchema = z.strictObject({
  format: z.literal("fitdata"),
  version: supportedVersionSchema,
  domainVersions: domainVersionsSchema.optional(),
  profiles: z.array(codeSchema).max(50).optional(),
  requiredProfiles: z.array(codeSchema).max(50).optional(),
  subject: subjectIdSchema.optional(),
  producer: z.strictObject({ name: text, version: text }).optional(),
  references: z.enum(["closed", "external"]),
  externalReferences: z
    .array(entityReferenceSchema)
    .max(LIMITS.records)
    .optional(),
});

export const documentSchema = z.strictObject({
  ...documentHeaderSchema.shape,
  records: z.array(recordSchema).max(LIMITS.records),
});

export type WireRecord = z.input<typeof recordSchema>;
export type FitDataRecord = z.output<typeof recordSchema>;
export type FitDataDocumentHeader = z.output<typeof documentHeaderSchema>;
export type WireDocument = z.input<typeof documentSchema>;
export type FitDataDocument = z.output<typeof documentSchema>;

export const documentHeader = {
  format: "fitdata",
  version: FORMAT_VERSION,
  producer: { name: "fitdata", version: FORMAT_VERSION },
  references: "closed",
} satisfies Omit<FitDataDocument, "records">;
export type {
  DefinitionReference,
  EntityReference,
  MetricAmount,
  Quantity,
  RecordReference,
} from "@fitdata/core";
export type { FitnessLoad } from "@fitdata/fitness";
