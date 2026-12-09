import {
  compareDecimal,
  convertQuantity,
  textSchema,
  type ValidationIssue,
  type ValidationResult,
  validateContract,
} from "@fitdata/core";
import { z } from "zod";
import { checkFood, issue } from "./food.js";
import {
  type CalculatedNutrition,
  type CompositionBasis,
  compositionBasisSchema,
  type Food,
  type FoodComposition,
  type FoodIntake,
  foodSchema,
  type NutrientValue,
} from "./schema.js";

const inputSchema = z.strictObject({
  food: foodSchema,
  compositionId: textSchema,
  consumed: compositionBasisSchema,
});

/** Builds a detached food snapshot. No catalogue lookup occurs after this call. */
export function createFoodIntake(input: unknown): ValidationResult<FoodIntake> {
  const parsed = validateContract(inputSchema, input, (value, issues) => {
    const foodIssues: ValidationIssue[] = [];
    checkFood(value.food, foodIssues);
    issues.push(...foodIssues.map((i) => ({ ...i, path: `/food${i.path}` })));
    checkConsumption(value.food, value.compositionId, value.consumed, issues);
  });
  if (!parsed.ok) return parsed;
  const { food, compositionId, consumed } = parsed.value;
  const calculated = calculateIntake(food, compositionId, consumed);
  if (!calculated.ok) return calculated;
  return {
    ok: true,
    value: {
      kind: "food",
      snapshot: food,
      compositionId,
      consumed,
      nutrition: calculated.value,
    },
    issues: [],
  };
}

export function checkConsumption(
  food: Food,
  compositionId: string,
  consumed: CompositionBasis,
  issues: ValidationIssue[],
) {
  if (!food.compositions.some((c) => c.id === compositionId))
    issues.push(
      issue(
        "missing_composition",
        "/compositionId",
        "Select a composition in the food snapshot.",
      ),
    );
  if (consumed.kind === "serving") {
    const serving = food.servings.find((s) => s.id === consumed.servingId);
    if (!serving)
      issues.push(
        issue(
          "missing_serving",
          "/consumed",
          "The consumed serving must exist in the food snapshot.",
        ),
      );
    else if (!serving.compositionIds.includes(compositionId))
      issues.push(
        issue(
          "serving_composition_mismatch",
          "/consumed",
          "The serving does not apply to the selected composition.",
        ),
      );
  }
}

function failure(code: string, message: string): ValidationResult<never> {
  return { ok: false, issues: [issue(code, "", message)] };
}
function resolveServing(
  food: Food,
  portion: CompositionBasis,
): CompositionBasis {
  if (portion.kind !== "serving") return portion;
  const serving = food.servings.find((s) => s.id === portion.servingId);
  // An unweighed serving is still usable against the same named serving basis.
  if (!serving?.equivalent) return portion;
  return {
    ...serving.equivalent,
    amount: (portion.amount / serving.amount) * serving.equivalent.amount,
  };
}
function convertPortion(
  consumed: CompositionBasis,
  basis: CompositionBasis,
  composition: FoodComposition,
): ValidationResult<CompositionBasis> {
  if (consumed.kind === "serving" || basis.kind === "serving") {
    if (
      consumed.kind === "serving" &&
      basis.kind === "serving" &&
      consumed.servingId === basis.servingId
    )
      return { ok: true, value: consumed, issues: [] };
    return failure(
      "serving_equivalent_required",
      "Different serving bases require explicit physical equivalents.",
    );
  }
  if (consumed.kind === basis.kind) {
    const converted = convertQuantity({
      value: consumed.amount,
      from: consumed.unit,
      to: basis.unit,
    });
    if (!converted.ok) return converted;
    return {
      ok: true,
      value: { ...basis, amount: converted.value.value },
      issues: [],
    };
  }
  const equivalent = composition.massVolumeEquivalent;
  if (!equivalent)
    return failure(
      "mass_volume_equivalent_required",
      "Mass/volume conversion requires an equivalent for this composition.",
    );
  const from = consumed.kind === "mass" ? equivalent.mass : equivalent.volume;
  const to = basis.kind === "mass" ? equivalent.mass : equivalent.volume;
  const converted = convertQuantity({
    value: consumed.amount,
    from: consumed.unit,
    to: from.unit,
  });
  if (!converted.ok) return converted;
  const result = convertQuantity({
    value: (converted.value.value / from.amount) * to.amount,
    from: to.unit,
    to: basis.unit,
  });
  if (!result.ok) return result;
  return {
    ok: true,
    value: { ...basis, amount: result.value.value },
    issues: [],
  };
}

// Inputs are parsed and semantically checked at the public API boundary.
export function calculateIntake(
  food: Food,
  compositionId: string,
  consumed: CompositionBasis,
): ValidationResult<CalculatedNutrition> {
  const composition = food.compositions.find((c) => c.id === compositionId);
  if (!composition)
    return failure(
      "missing_composition",
      "Select a composition in the food snapshot.",
    );
  const basis = resolveServing(food, composition.basis);
  const resolved = convertPortion(
    resolveServing(food, consumed),
    basis,
    composition,
  );
  if (!resolved.ok) return resolved;
  const factor = resolved.value.amount / basis.amount;
  if (
    !Number.isFinite(factor) ||
    factor <= 0 ||
    !Number.isFinite(basis.amount) ||
    basis.amount <= 0 ||
    resolved.value.amount <= 0 ||
    resolved.value.amount > Number.MAX_SAFE_INTEGER
  )
    return failure(
      "numeric_range",
      "Portion scaling overflowed or underflowed.",
    );
  const totals: NutrientValue[] = [];
  for (const nutrient of composition.nutrients) {
    const derived = {
      ...nutrient,
      nutrient: { ...nutrient.nutrient },
      ...(nutrient.source ? { source: { ...nutrient.source } } : {}),
    };
    if (nutrient.value.kind === "absent") {
      totals.push({ ...derived, value: { ...nutrient.value } });
      continue;
    }
    const original = Number(nutrient.value.value);
    if (
      !Number.isFinite(original) ||
      compareDecimal(original, nutrient.value.value) !== 0
    )
      return failure(
        "decimal_precision",
        "This source decimal cannot be scaled by the numeric calculator without losing digits. Preserve reported totals instead.",
      );
    const value = original * factor;
    if (
      !Number.isFinite(value) ||
      (value === 0 && original !== 0) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value))
    )
      return failure(
        "numeric_range",
        "Nutrient scaling exceeds numeric precision or range.",
      );
    totals.push({
      ...derived,
      value: { ...nutrient.value, value },
      method: "calculated",
    });
  }
  return {
    ok: true,
    value: {
      kind: "calculated",
      method: "fitdata:food_scaling@1",
      resolvedAmount: { ...resolved.value },
      totals,
    },
    issues: [],
  };
}
