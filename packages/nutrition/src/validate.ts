import {
  checkTimezone,
  createMetricValidator,
  type MetricValidator,
  measurementMetrics,
  type ValidationIssue,
  validateContract,
} from "@fitdata/core";
import { z } from "zod";
import {
  checkFood,
  checkNutrients,
  issue,
  type NutrientResolver,
} from "./food.js";
import { calculateIntake, checkConsumption } from "./intake.js";
import {
  type CalculatedNutrition,
  intakeSchema,
  mealSchema,
  type NutritionRecord,
  nutritionRecordSchema,
} from "./schema.js";

// Allow independent IEEE-754 implementations a small relative rounding difference.
function close(a: number, b: number) {
  return (
    a === b || Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 1e-12
  );
}
function sameCalculation(a: CalculatedNutrition, b: CalculatedNutrition) {
  const left = a.resolvedAmount,
    right = b.resolvedAmount;
  if (left.kind !== right.kind || !close(left.amount, right.amount))
    return false;
  if (left.kind === "serving" && right.kind === "serving") {
    if (left.servingId !== right.servingId) return false;
  } else if (
    left.kind !== "serving" &&
    right.kind !== "serving" &&
    left.unit !== right.unit
  )
    return false;
  if (a.totals.length !== b.totals.length) return false;
  return a.totals.every((n) => {
    const expected = b.totals.find((e) => e.nutrient.id === n.nutrient.id);
    if (
      !expected ||
      expected.nutrient.version !== n.nutrient.version ||
      expected.method !== n.method
    )
      return false;
    const x = n.value,
      y = expected.value;
    if (x.kind === "absent" && y.kind === "absent")
      return x.reason === y.reason;
    return (
      x.kind === "quantity" &&
      y.kind === "quantity" &&
      x.unit === y.unit &&
      x.comparator === y.comparator &&
      close(Number(x.value), Number(y.value))
    );
  });
}
export function checkNutritionRecord(
  record: NutritionRecord,
  issues: ValidationIssue[],
  metrics?: MetricValidator,
  resolveNutrient?: NutrientResolver,
) {
  const emit = (i: ValidationIssue) => issues.push(i);
  switch (record.kind) {
    case "nutrition.nutrient":
      return;
    case "nutrition.food":
      checkFood(record, issues, resolveNutrient);
      return;
    case "nutrition.recipe": {
      const seenIds = new Set<string>();
      for (const [j, ingredient] of record.ingredients.entries()) {
        const at = `/ingredients/${j}`;
        if (seenIds.has(ingredient.id))
          issues.push(
            issue(
              "duplicate_ingredient",
              `${at}/id`,
              "Ingredient IDs must be unique within a recipe.",
            ),
          );
        seenIds.add(ingredient.id);
        if (!ingredient.food && !ingredient.snapshot)
          issues.push(
            issue(
              "missing_ingredient_food",
              at,
              "A recipe ingredient requires a food reference or snapshot.",
            ),
          );
        if (ingredient.snapshot) {
          const snapIssues: ValidationIssue[] = [];
          checkFood(ingredient.snapshot, snapIssues, resolveNutrient);
          issues.push(
            ...snapIssues.map((i) => ({
              ...i,
              path: `${at}/snapshot${i.path}`,
            })),
          );
        }
      }
      for (const [j, comp] of (record.compositions ?? []).entries()) {
        checkNutrients(
          comp.nutrients,
          `/compositions/${j}/nutrients`,
          issues,
          resolveNutrient,
        );
      }
      return;
    }
    case "nutrition.profile": {
      const seenKeys = new Set<string>();
      for (const [j, restriction] of record.restrictions.entries()) {
        if (seenKeys.has(restriction.key))
          issues.push(
            issue(
              "duplicate_restriction",
              `/restrictions/${j}/key`,
              "Dietary restriction keys must be unique.",
            ),
          );
        seenKeys.add(restriction.key);
      }
      return;
    }
    case "nutrition.goal": {
      checkTimezone(record.timezone, "/timezone", emit);
      const checker =
        metrics ?? createMetricValidator(measurementMetrics, emit);
      checker.amounts(record.targets, "/targets");
      return;
    }
    case "nutrition.meal":
      if (record.time.kind === "date")
        checkTimezone(record.time.timezone, "/time/timezone", emit);
      if (record.entries.some((e) => e.id === record.id))
        issues.push(
          issue(
            "self_reference",
            "/entries",
            "A meal cannot reference its own record ID as an intake.",
          ),
        );
      if (
        new Set(record.entries.map((e) => e.id)).size !== record.entries.length
      )
        issues.push(
          issue(
            "duplicate_intake",
            "/entries",
            "A meal cannot include more than one revision of the same intake.",
          ),
        );
      return;
    case "nutrition.intake": {
      if (record.time.kind === "date")
        checkTimezone(record.time.timezone, "/time/timezone", emit);
      for (const [j, component] of (
        record.capture?.components ?? []
      ).entries()) {
        checkNutrients(
          component.totals,
          `/capture/components/${j}/totals`,
          issues,
          resolveNutrient,
        );
      }
      const intake = record.intake;
      if (intake.kind === "nutrients") {
        checkNutrients(
          intake.totals,
          "/intake/totals",
          issues,
          resolveNutrient,
        );
        return;
      }
      const foodIssues: ValidationIssue[] = [];
      checkFood(intake.snapshot, foodIssues, resolveNutrient);
      issues.push(
        ...foodIssues.map((i) => ({ ...i, path: `/intake/snapshot${i.path}` })),
      );
      const consumptionIssues: ValidationIssue[] = [];
      checkConsumption(
        intake.snapshot,
        intake.compositionId,
        intake.consumed,
        consumptionIssues,
      );
      issues.push(
        ...consumptionIssues.map((i) => ({ ...i, path: `/intake${i.path}` })),
      );
      if (intake.nutrition.kind !== "unavailable")
        checkNutrients(
          intake.nutrition.totals,
          "/intake/nutrition/totals",
          issues,
          resolveNutrient,
        );
      if (intake.nutrition.kind === "calculated" && issues.length === 0) {
        const expected = calculateIntake(
          intake.snapshot,
          intake.compositionId,
          intake.consumed,
        );
        if (!expected.ok)
          issues.push(
            ...expected.issues.map((i) => ({
              ...i,
              path: `/intake/nutrition${i.path}`,
            })),
          );
        else if (!sameCalculation(intake.nutrition, expected.value))
          issues.push(
            issue(
              "calculation_mismatch",
              "/intake/nutrition",
              "Calculated amounts must match the selected snapshot and consumed portion.",
            ),
          );
      }
      return;
    }
    default: {
      const exhaustive: never = record;
      return exhaustive;
    }
  }
}
export function validateNutritionRecord(input: unknown) {
  return validateContract(nutritionRecordSchema, input, (record, issues) =>
    checkNutritionRecord(record, issues),
  );
}
const mealEntriesSchema = z.strictObject({
  meal: mealSchema,
  entries: z.array(intakeSchema).min(1).max(1000),
});
/** A closed set: each meal reference must resolve to exactly one supplied entry. */
export function validateMealEntries(input: unknown) {
  return validateContract(
    mealEntriesSchema,
    input,
    ({ meal, entries }, issues) => {
      const mealIssues: ValidationIssue[] = [];
      checkNutritionRecord(meal, mealIssues);
      issues.push(...mealIssues.map((i) => ({ ...i, path: `/meal${i.path}` })));
      const byId = new Map(entries.map((e) => [e.id, e]));
      if (byId.size !== entries.length)
        issues.push(
          issue(
            "duplicate_intake",
            "/entries",
            "Supply one revision per intake ID.",
          ),
        );
      const referenced = new Set(meal.entries.map((e) => e.id));
      for (const [i, entry] of entries.entries()) {
        const entryIssues: ValidationIssue[] = [];
        checkNutritionRecord(entry, entryIssues);
        issues.push(
          ...entryIssues.map((e) => ({ ...e, path: `/entries/${i}${e.path}` })),
        );
        if (
          entry.subject !== undefined &&
          meal.subject !== undefined &&
          entry.subject !== meal.subject
        )
          issues.push(
            issue(
              "subject_mismatch",
              `/entries/${i}/subject`,
              "A meal and its intakes must have the same subject.",
            ),
          );
        if (!referenced.has(entry.id))
          issues.push(
            issue(
              "unreferenced_intake",
              `/entries/${i}/id`,
              "This intake is not referenced by the meal.",
            ),
          );
      }
      for (const [i, ref] of meal.entries.entries()) {
        const entry = byId.get(ref.id);
        if (!entry || entry.revision !== ref.revision)
          issues.push(
            issue(
              "unresolved_intake",
              `/meal/entries/${i}`,
              "Meal references require the exact intake ID and revision.",
            ),
          );
      }
    },
  );
}
