import {
  compareDecimal,
  type DefinitionReference,
  energyUnitSchema,
  massUnitSchema,
  type ValidationIssue,
} from "@fitdata/core";
import { getCanonicalNutrient } from "./registry.js";
import type { Food, Nutrient, NutrientValue } from "./schema.js";

export type NutrientResolver = (
  reference: DefinitionReference,
) => Nutrient | undefined;

export function issue(
  code: string,
  path: string,
  message: string,
): ValidationIssue {
  return { code, path, message, severity: "error" };
}

function unitMatchesQuantityKind(
  quantityKind: Nutrient["quantityKind"],
  unit: string,
): boolean {
  switch (quantityKind) {
    case "mass":
      return massUnitSchema.safeParse(unit).success;
    case "energy":
      return energyUnitSchema.safeParse(unit).success;
    case "fraction":
      return unit === "%" || unit === "1";
    case "activity":
    case "other":
      return unit.length > 0;
  }
}

export function checkNutrients(
  values: NutrientValue[],
  path: string,
  issues: ValidationIssue[],
  resolveNutrient?: NutrientResolver,
) {
  const seen = new Set<string>();
  for (const [i, n] of values.entries()) {
    if (seen.has(n.nutrient.id))
      issues.push(
        issue(
          "duplicate_nutrient",
          `${path}/${i}`,
          "A composition cannot repeat a nutrient identity.",
        ),
      );
    seen.add(n.nutrient.id);
    const resolved = resolveNutrient
      ? resolveNutrient(n.nutrient)
      : getCanonicalNutrient(n.nutrient.id, n.nutrient.version);
    const canonicalAnyVersion = getCanonicalNutrient(n.nutrient.id);
    if (!resolved && canonicalAnyVersion && !resolveNutrient) {
      issues.push(
        issue(
          "unknown_nutrient_version",
          `${path}/${i}/nutrient/version`,
          `Unknown version ${n.nutrient.version} for canonical nutrient ${n.nutrient.id}.`,
        ),
      );
    }
    const definitionForUnit = resolved ?? canonicalAnyVersion;
    if (n.value.kind === "quantity") {
      if (compareDecimal(n.value.value, 0) < 0)
        issues.push(
          issue(
            "negative_nutrient",
            `${path}/${i}/value`,
            "Nutrient quantities cannot be negative.",
          ),
        );
      if (
        typeof n.value.value === "number" &&
        Number.isInteger(n.value.value) &&
        !Number.isSafeInteger(n.value.value)
      )
        issues.push(
          issue(
            "unsafe_integer",
            `${path}/${i}/value`,
            "Use a decimal string to preserve large integer digits.",
          ),
        );
      if (
        definitionForUnit &&
        !unitMatchesQuantityKind(definitionForUnit.quantityKind, n.value.unit)
      )
        issues.push(
          issue(
            "nutrient_unit",
            `${path}/${i}/value/unit`,
            `Unit ${n.value.unit} is incompatible with nutrient ${n.nutrient.id} (${definitionForUnit.quantityKind}).`,
          ),
        );
    }
  }
}
export function checkFood(
  food: Food,
  issues: ValidationIssue[],
  resolveNutrient?: NutrientResolver,
) {
  const servings = new Map(food.servings.map((s) => [s.id, s]));
  const compositions = new Set(food.compositions.map((c) => c.id));
  if (servings.size !== food.servings.length)
    issues.push(
      issue(
        "duplicate_serving",
        "/servings",
        "Serving IDs must be unique within a food version.",
      ),
    );
  if (compositions.size !== food.compositions.length)
    issues.push(
      issue(
        "duplicate_composition",
        "/compositions",
        "Composition IDs must be unique within a food version.",
      ),
    );
  for (const [i, serving] of food.servings.entries()) {
    if (new Set(serving.compositionIds).size !== serving.compositionIds.length)
      issues.push(
        issue(
          "duplicate_composition",
          `/servings/${i}/compositionIds`,
          "A serving cannot repeat a composition ID.",
        ),
      );
    for (const id of serving.compositionIds)
      if (!compositions.has(id))
        issues.push(
          issue(
            "missing_composition",
            `/servings/${i}/compositionIds`,
            "Serving applicability must resolve within this food version.",
          ),
        );
  }
  for (const [i, c] of food.compositions.entries()) {
    if (c.basis.kind === "serving") {
      const serving = servings.get(c.basis.servingId);
      if (!serving)
        issues.push(
          issue(
            "missing_serving",
            `/compositions/${i}/basis`,
            "The basis must reference a serving in this food version.",
          ),
        );
      else if (!serving.compositionIds.includes(c.id))
        issues.push(
          issue(
            "serving_composition_mismatch",
            `/compositions/${i}/basis`,
            "The serving must apply to this composition.",
          ),
        );
    }
    checkNutrients(
      c.nutrients,
      `/compositions/${i}/nutrients`,
      issues,
      resolveNutrient,
    );
  }
}
