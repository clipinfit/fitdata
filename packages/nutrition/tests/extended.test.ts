import { describe, expect, it } from "vitest";
import {
  canonicalNutrientRegistry,
  getCanonicalNutrient,
  validateNutritionRecord,
} from "../src/index.js";

describe("nutrition registry, recipes, profiles, allergens, and capture components", () => {
  it("ships a valid reviewed canonical nutrient registry", () => {
    expect(canonicalNutrientRegistry.nutrients.length).toBeGreaterThanOrEqual(
      25,
    );
    expect(getCanonicalNutrient("fitdata:protein")?.preferredUnit).toBe("g");
    expect(getCanonicalNutrient("fitdata:sodium")?.preferredUnit).toBe("mg");
    expect(getCanonicalNutrient("fitdata:salt")?.preferredUnit).toBe("g");
    for (const nutrient of canonicalNutrientRegistry.nutrients) {
      expect(validateNutritionRecord(nutrient).ok).toBe(true);
    }
  });

  it("validates recipes, dietary profiles, food allergens, and AI capture components", () => {
    const recipe = validateNutritionRecord({
      kind: "nutrition.recipe",
      id: "example:protein-oats",
      version: "1",
      names: [{ language: "en", text: "Protein Oats" }],
      servingsYield: 1,
      cookedYield: { kind: "mass", amount: 320, unit: "g" },
      yieldFactor: 1.05,
      ingredients: [
        {
          id: "oats",
          food: { id: "example:rolled-oats", version: "1" },
          amount: { kind: "mass", amount: 60, unit: "g" },
        },
      ],
    });
    expect(recipe.ok).toBe(true);

    const badRecipe = validateNutritionRecord({
      kind: "nutrition.recipe",
      id: "example:bad-recipe",
      version: "1",
      names: [{ language: "en", text: "Bad" }],
      servingsYield: 1,
      ingredients: [
        { id: "missing", amount: { kind: "mass", amount: 50, unit: "g" } },
      ],
    });
    expect(badRecipe.ok).toBe(false);

    const profile = validateNutritionRecord({
      kind: "nutrition.profile",
      id: "example:diet-1",
      revision: 1,
      dietPattern: "omnivore",
      restrictions: [
        {
          key: "fitdata:lactose",
          label: "Lactose",
          kind: "intolerance",
          strictness: "limit",
          diagnosedByProfessional: false,
        },
      ],
      customAvoids: [{ key: "raw-onion", label: "Raw onion" }],
    });
    expect(profile.ok).toBe(true);

    const photoIntake = validateNutritionRecord({
      kind: "nutrition.intake",
      id: "example:photo-lunch",
      revision: 1,
      time: { kind: "date", date: "2026-11-01", timezone: "Europe/Madrid" },
      intake: {
        kind: "nutrients",
        name: "Grilled chicken bowl",
        totals: [
          {
            nutrient: { id: "fitdata:energy_intake", version: "1" },
            value: {
              kind: "quantity",
              comparator: "=",
              value: 580,
              unit: "kcal",
            },
            method: "estimated",
          },
        ],
      },
      capture: {
        method: "fitdata:meal_photo",
        evidence: [{ system: "clipin:image", id: "img-1" }],
        algorithm: { id: "clipin:vision", version: "1" },
        review: "confirmed",
        confidence: 0.86,
        reviewFlags: ["clipin:portion_estimated"],
        components: [
          {
            title: "Grilled chicken breast",
            quantity: 180,
            unit: "g",
            confidence: 0.91,
            totals: [
              {
                nutrient: { id: "fitdata:protein", version: "1" },
                value: {
                  kind: "quantity",
                  comparator: "=",
                  value: 54,
                  unit: "g",
                },
                method: "estimated",
              },
            ],
          },
        ],
      },
    });
    expect(photoIntake.ok).toBe(true);

    const goal = validateNutritionRecord({
      kind: "nutrition.goal",
      id: "example:goal-1",
      revision: 1,
      effectiveDate: "2026-11-01",
      timezone: "Europe/Madrid",
      focus: "muscle_gain",
      status: "confirmed",
      source: "coach",
      reason: "Increase protein during hypertrophy block",
      targets: [{ metric: "fitdata:protein", value: 165, unit: "g" }],
    });
    expect(goal.ok).toBe(true);
  });
});
