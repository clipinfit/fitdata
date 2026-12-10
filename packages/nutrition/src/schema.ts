import {
  codeSchema,
  codingSchema,
  definitionReferenceSchema,
  localizedTextSchema,
  massUnitSchema,
  methodSchema,
  metricAmountSchema,
  qualifiedQuantitySchema,
  recordEnvelopeSchema,
  referenceSchema,
  sourceReferenceSchema,
  textSchema,
  timeSchema,
  versionedEnvelopeSchema,
  volumeUnitSchema,
} from "@fitdata/core";
import { z } from "zod";

export const NUTRITION_SCHEMA_VERSION = "0.1.0-beta.2";
const names = z.array(localizedTextSchema).min(1).max(100);
const amount = z.number().positive().max(Number.MAX_SAFE_INTEGER);
export const massAmountSchema = z.strictObject({
  kind: z.literal("mass"),
  amount,
  unit: massUnitSchema,
});
export const volumeAmountSchema = z.strictObject({
  kind: z.literal("volume"),
  amount,
  unit: volumeUnitSchema,
});
export const compositionBasisSchema = z.discriminatedUnion("kind", [
  massAmountSchema,
  volumeAmountSchema,
  z.strictObject({ kind: z.literal("serving"), amount, servingId: textSchema }),
]);
export const servingDefinitionSchema = z.strictObject({
  id: textSchema,
  names,
  amount,
  compositionIds: z.array(textSchema).min(1).max(100),
  equivalent: z
    .discriminatedUnion("kind", [massAmountSchema, volumeAmountSchema])
    .optional(),
});
export const nutrientValueSchema = z.strictObject({
  nutrient: definitionReferenceSchema,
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
const nutrients = z.array(nutrientValueSchema).max(500);
export const foodCompositionSchema = z.strictObject({
  id: textSchema,
  state: z.enum(["raw", "cooked", "as_sold", "prepared", "unknown"]),
  basis: compositionBasisSchema,
  nutrients,
  massVolumeEquivalent: z
    .strictObject({
      mass: massAmountSchema,
      volume: volumeAmountSchema,
      source: sourceReferenceSchema,
    })
    .optional(),
});
export const foodAllergensSchema = z.strictObject({
  contains: z.array(codeSchema).max(50),
  mayContain: z.array(codeSchema).max(50).optional(),
});
export const nutrientSchema = z.strictObject({
  ...versionedEnvelopeSchema.shape,
  kind: z.literal("nutrition.nutrient"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  names,
  definition: textSchema,
  quantityKind: z.enum(["mass", "energy", "activity", "fraction", "other"]),
  preferredUnit: textSchema,
  externalCodes: z.array(codingSchema).max(100),
});
export const foodSchema = z.strictObject({
  ...versionedEnvelopeSchema.shape,
  kind: z.literal("nutrition.food"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  names,
  foodType: z.enum([
    "generic",
    "branded",
    "restaurant",
    "prepared_dish",
    "custom",
  ]),
  brand: textSchema.optional(),
  derivedFrom: definitionReferenceSchema.optional(),
  identifiers: z.array(codingSchema).max(100),
  sources: z.array(sourceReferenceSchema).min(1).max(100),
  servings: z.array(servingDefinitionSchema).max(100),
  compositions: z.array(foodCompositionSchema).max(100),
  allergens: foodAllergensSchema.optional(),
});
export const calculatedNutritionSchema = z.strictObject({
  kind: z.literal("calculated"),
  method: z.literal("fitdata:food_scaling@1"),
  resolvedAmount: compositionBasisSchema,
  totals: nutrients,
});
export const foodIntakeSchema = z.strictObject({
  kind: z.literal("food"),
  snapshot: foodSchema,
  compositionId: textSchema,
  consumed: compositionBasisSchema,
  nutrition: z.discriminatedUnion("kind", [
    calculatedNutritionSchema,
    z.strictObject({
      kind: z.literal("reported"),
      totals: nutrients,
      source: sourceReferenceSchema,
    }),
    z.strictObject({ kind: z.literal("unavailable"), reason: codeSchema }),
  ]),
});
export const captureComponentSchema = z.strictObject({
  title: textSchema,
  quantity: z.number().positive().optional(),
  unit: textSchema.optional(),
  totals: nutrients,
  confidence: z.number().min(0).max(1).optional(),
});
export const intakeSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("nutrition.intake"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  time: timeSchema,
  source: sourceReferenceSchema.optional(),
  meal: codeSchema.optional(),
  intake: z.discriminatedUnion("kind", [
    foodIntakeSchema,
    z.strictObject({
      kind: z.literal("nutrients"),
      name: textSchema,
      totals: nutrients,
    }),
  ]),
  capture: z
    .strictObject({
      method: codeSchema,
      evidence: z.array(sourceReferenceSchema).max(100),
      algorithm: methodSchema.optional(),
      review: z.enum(["unreviewed", "confirmed", "corrected"]),
      confidence: z.number().min(0).max(1).optional(),
      reviewFlags: z.array(codeSchema).max(50).optional(),
      components: z.array(captureComponentSchema).max(100).optional(),
    })
    .optional(),
});
export const mealSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("nutrition.meal"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  time: timeSchema,
  source: sourceReferenceSchema.optional(),
  name: textSchema,
  category: codingSchema.optional(),
  entries: z.array(referenceSchema).min(1).max(1000),
});
export const nutritionGoalSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("nutrition.goal"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  effectiveDate: z.iso.date(),
  timezone: textSchema.optional(),
  focus: z
    .enum(["fat_loss", "maintain", "muscle_gain", "performance", "clinical"])
    .optional(),
  status: z.enum(["draft", "confirmed"]).optional(),
  source: z.enum(["inferred", "manual", "coach"]).optional(),
  reason: textSchema.optional(),
  targets: z.array(metricAmountSchema).min(1).max(100),
});
export const recipeIngredientSchema = z.strictObject({
  id: textSchema,
  food: definitionReferenceSchema.optional(),
  snapshot: foodSchema.optional(),
  compositionId: textSchema.optional(),
  amount: compositionBasisSchema,
  notes: textSchema.optional(),
});
export const recipeSchema = z.strictObject({
  ...versionedEnvelopeSchema.shape,
  kind: z.literal("nutrition.recipe"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  names,
  servingsYield: amount,
  cookedYield: z
    .discriminatedUnion("kind", [massAmountSchema, volumeAmountSchema])
    .optional(),
  yieldFactor: z.number().positive().max(100).optional(),
  ingredients: z.array(recipeIngredientSchema).min(1).max(200),
  compositions: z.array(foodCompositionSchema).max(20).optional(),
});
export const dietaryRestrictionSchema = z.strictObject({
  key: codeSchema,
  label: textSchema,
  kind: z.enum([
    "preference",
    "intolerance",
    "allergy",
    "medical",
    "suspected_trigger",
  ]),
  strictness: z.enum(["avoid", "limit", "notice_only"]),
  diagnosedByProfessional: z.boolean().optional(),
  notes: textSchema.optional(),
});
export const nutritionProfileSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("nutrition.profile"),
  schemaVersion: z.literal(NUTRITION_SCHEMA_VERSION).optional(),
  dietPattern: z
    .enum(["none", "omnivore", "vegetarian", "vegan", "pescatarian", "other"])
    .optional(),
  restrictions: z.array(dietaryRestrictionSchema).max(100),
  customAvoids: z
    .array(
      z.strictObject({
        key: textSchema,
        label: textSchema,
        notes: textSchema.optional(),
      }),
    )
    .max(100)
    .optional(),
});
export const nutritionRecordSchema = z.discriminatedUnion("kind", [
  foodSchema,
  nutrientSchema,
  intakeSchema,
  mealSchema,
  nutritionGoalSchema,
  recipeSchema,
  nutritionProfileSchema,
]);
export type Food = z.output<typeof foodSchema>;
export type FoodAllergens = z.output<typeof foodAllergensSchema>;
export type FoodComposition = z.output<typeof foodCompositionSchema>;
export type CompositionBasis = z.output<typeof compositionBasisSchema>;
export type NutrientValue = z.output<typeof nutrientValueSchema>;
export type Nutrient = z.output<typeof nutrientSchema>;
export type FoodIntake = z.output<typeof foodIntakeSchema>;
export type CalculatedNutrition = z.output<typeof calculatedNutritionSchema>;
export type CaptureComponent = z.output<typeof captureComponentSchema>;
export type Intake = z.output<typeof intakeSchema>;
export type Meal = z.output<typeof mealSchema>;
export type NutritionGoal = z.output<typeof nutritionGoalSchema>;
export type Recipe = z.output<typeof recipeSchema>;
export type RecipeIngredient = z.output<typeof recipeIngredientSchema>;
export type DietaryRestriction = z.output<typeof dietaryRestrictionSchema>;
export type NutritionProfile = z.output<typeof nutritionProfileSchema>;
export type NutritionRecord = z.output<typeof nutritionRecordSchema>;
export type WireNutritionRecord = z.input<typeof nutritionRecordSchema>;
