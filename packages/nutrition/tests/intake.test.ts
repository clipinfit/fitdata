import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  type CompositionBasis,
  createFoodIntake,
  type Food,
  type FoodIntake,
  foodSchema,
  intakeSchema,
  mealSchema,
  validateMealEntries,
  validateNutritionRecord,
} from "../src/index.js";

const load = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../examples/domains/nutrition/${name}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
const food = () => foodSchema.parse(load("yogurt"));
const entry = () => intakeSchema.parse(load("food-intake"));
const quick = () => intakeSchema.parse(load("quick-intake"));
const meal = () => mealSchema.parse(load("meal"));
function calculate(consumed: CompositionBasis, source = food()): FoodIntake {
  const result = createFoodIntake({
    food: source,
    compositionId: "as-sold",
    consumed,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.value;
}
function totals(intake: FoodIntake) {
  if (intake.nutrition.kind !== "calculated") throw new Error("Not calculated");
  return intake.nutrition.totals.map((n) =>
    n.value.kind === "quantity" ? Number(n.value.value) : n.value.reason,
  );
}
it.each(["yogurt", "food-intake", "quick-intake", "meal"])(
  "validates the %s example",
  (name) => {
    const result = validateNutritionRecord(load(name));
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  },
);
it.each([
  ["small-pot", 1, 125, 75, 12.5],
  ["small-pot", 1.5, 187.5, 112.5, 18.75],
  ["large-pot", 1, 200, 120, 20],
  ["spoonful", 3, 45, 27, 4.5],
])("scales %s × %s", (servingId, amount, grams, kcal, protein) => {
  const result = calculate({
    kind: "serving",
    amount: Number(amount),
    servingId: String(servingId),
  });
  expect(result.nutrition).toMatchObject({
    resolvedAmount: { kind: "mass", amount: grams, unit: "g" },
  });
  expect(totals(result).slice(0, 2)).toEqual([kcal, protein]);
});
it("keeps source units and nutrient units separate from resolved amounts", () => {
  const input: CompositionBasis = { kind: "mass", amount: 2, unit: "[oz_av]" };
  const intake = calculate(input);
  expect(intake.consumed).toEqual(input);
  expect(intake.snapshot.compositions[0]?.basis).toEqual({
    kind: "mass",
    amount: 100,
    unit: "g",
  });
  expect(intake.nutrition).toMatchObject({
    resolvedAmount: { amount: 56.69904625, unit: "g" },
  });
  const expected = 56.69904625 / 100;
  expect(Number(totals(intake)[0])).toBeCloseTo(60 * expected, 10);
  if (intake.nutrition.kind !== "calculated") throw new Error("Not calculated");
  expect(
    intake.nutrition.totals.map((n) =>
      n.value.kind === "quantity" ? n.value.unit : "absent",
    ),
  ).toEqual(["kcal", "g", "mg", "g", "absent"]);
  expect(intake.nutrition.totals[3]?.value).toMatchObject({
    comparator: "<",
    unit: "g",
  });
  expect(intake.nutrition.totals[4]?.value).toEqual({
    kind: "absent",
    reason: "fitdata:not_reported",
  });
});
it("detaches the complete historical snapshot from catalogue changes", () => {
  const source = food();
  const original = structuredClone(source);
  const intake = calculate(
    { kind: "serving", servingId: "small-pot", amount: 1.5 },
    source,
  );
  source.version = "2";
  source.names[0] = { language: "en", text: "Changed food" };
  source.servings.length = 0;
  source.compositions.length = 0;
  expect(intake.snapshot).toEqual(original);
  expect(totals(intake).slice(0, 2)).toEqual([112.5, 18.75]);
  expect(validateNutritionRecord({ ...entry(), intake }).ok).toBe(true);
});
it("scales volume bases and uses a composition-specific mass/volume equivalent", () => {
  const source = food();
  const c = source.compositions[0];
  if (!c) throw new Error("Missing composition");
  c.basis = { kind: "volume", amount: 100, unit: "mL" };
  expect(
    totals(calculate({ kind: "volume", amount: 0.25, unit: "L" }, source))[0],
  ).toBe(150);
  expect(
    createFoodIntake({
      food: source,
      compositionId: c.id,
      consumed: { kind: "mass", amount: 200, unit: "g" },
    }).ok,
  ).toBe(false);
  c.massVolumeEquivalent = {
    mass: { kind: "mass", amount: 200, unit: "g" },
    volume: { kind: "volume", amount: 250, unit: "mL" },
    source: { system: "example:measurement", id: "1" },
  };
  expect(
    totals(calculate({ kind: "mass", amount: 200, unit: "g" }, source))[0],
  ).toBe(150);
  c.basis = { kind: "mass", amount: 100, unit: "g" };
  expect(
    totals(calculate({ kind: "volume", amount: 250, unit: "mL" }, source))[0],
  ).toBe(120);
});
it("scales an unweighed serving only against the same named serving", () => {
  const source = food();
  const c = source.compositions[0],
    s = source.servings[0];
  if (!c || !s) throw new Error("Missing composition or serving");
  delete s.equivalent;
  c.basis = { kind: "serving", amount: 2, servingId: s.id };
  expect(
    totals(
      calculate({ kind: "serving", amount: 3, servingId: s.id }, source),
    )[0],
  ).toBe(90);
  expect(
    createFoodIntake({
      food: source,
      compositionId: c.id,
      consumed: { kind: "mass", amount: 125, unit: "g" },
    }).ok,
  ).toBe(false);
});
it("converts between two named serving sizes through their equivalents", () => {
  const source = food();
  const c = source.compositions[0];
  if (!c) throw new Error("Missing composition");
  c.basis = { kind: "serving", amount: 1, servingId: "small-pot" };
  expect(
    totals(
      calculate({ kind: "serving", amount: 1, servingId: "large-pot" }, source),
    )[0],
  ).toBe(96);
});
it.each([0, -1, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  "rejects invalid consumed amounts: %s",
  (amount) => {
    expect(
      createFoodIntake({
        food: food(),
        compositionId: "as-sold",
        consumed: { kind: "mass", amount, unit: "g" },
      }).ok,
    ).toBe(false);
  },
);
it("rejects missing and inapplicable serving/composition references", () => {
  const source = food();
  const c = source.compositions[0],
    s = source.servings[0];
  if (!c || !s) throw new Error("Missing composition or serving");
  source.compositions.push({
    ...structuredClone(c),
    id: "prepared",
    state: "prepared",
  });
  for (const [compositionId, servingId] of [
    ["missing", s.id],
    [c.id, "missing"],
    ["prepared", s.id],
  ]) {
    expect(
      createFoodIntake({
        food: source,
        compositionId,
        consumed: { kind: "serving", servingId, amount: 1 },
      }).ok,
    ).toBe(false);
  }
  s.compositionIds = ["missing"];
  expect(validateNutritionRecord(source).ok).toBe(false);
});
it("does not silently reduce precision in source decimal strings", () => {
  const source = food();
  const n = source.compositions[0]?.nutrients[0];
  if (n?.value.kind !== "quantity") throw new Error("Missing nutrient");
  n.value.value = "0.10000000000000001";
  expect(validateNutritionRecord(source).ok).toBe(true);
  const result = createFoodIntake({
    food: source,
    compositionId: "as-sold",
    consumed: { kind: "mass", amount: 100, unit: "g" },
  });
  expect(result.issues.map((i) => i.code)).toContain("decimal_precision");
});
it("rejects calculated totals or resolved quantities that disagree with the snapshot", () => {
  for (const change of ["totals", "quantity", "snapshot"]) {
    const e = entry();
    if (e.intake.kind !== "food" || e.intake.nutrition.kind !== "calculated")
      throw new Error("Missing food");
    if (change === "quantity") e.intake.nutrition.resolvedAmount.amount = 200;
    if (change === "snapshot")
      e.intake.snapshot.servings[0] = {
        id: "small-pot",
        names: [{ language: "en", text: "Pot" }],
        amount: 1,
        compositionIds: ["as-sold"],
        equivalent: { kind: "mass", amount: 999, unit: "g" },
      };
    if (change === "totals") e.intake.nutrition.totals = [];
    expect(validateNutritionRecord(e).issues.map((i) => i.code)).toContain(
      "calculation_mismatch",
    );
  }
});
it("supports custom foods, retained provider IDs, and reported label totals", () => {
  const source: Food = {
    ...food(),
    foodType: "custom",
    id: "example:custom",
    derivedFrom: { id: "example:provider-food", version: "1" },
    sources: [
      { system: "example:user-catalogue", id: "custom-1" },
      {
        system: "https://world.openfoodfacts.org",
        id: "synthetic-product",
        version: "synthetic-revision",
      },
    ],
  };
  const intake = calculate({ kind: "mass", amount: 100, unit: "g" }, source);
  expect(intake.snapshot.sources).toEqual(source.sources);
  intake.nutrition = {
    kind: "reported",
    source: { system: "example:import", id: "row-1" },
    totals: [
      {
        nutrient: { id: "example:energy", version: "1" },
        method: "imported",
        value: {
          kind: "quantity",
          comparator: "=",
          value: "63.00",
          unit: "kcal",
        },
      },
    ],
  };
  expect(validateNutritionRecord({ ...entry(), intake }).ok).toBe(true);
});
it("supports intake with unavailable nutrition and photo provenance without invented food identity", () => {
  const e = entry();
  if (e.intake.kind !== "food") throw new Error("Missing food");
  e.intake.nutrition = { kind: "unavailable", reason: "fitdata:not_reported" };
  expect(validateNutritionRecord(e).ok).toBe(true);
  const photo = quick();
  photo.capture = {
    method: "fitdata:meal_photo",
    evidence: [{ system: "example:media", id: "photo-1" }],
    algorithm: { id: "example:estimator", version: "1" },
    review: "unreviewed",
  };
  expect(validateNutritionRecord(photo).ok).toBe(true);
  expect(validateNutritionRecord({ ...photo, uploadStatus: "queued" }).ok).toBe(
    false,
  );
});
it("resolves food and quick entries into a meal without needing the catalogue", () => {
  const result = validateMealEntries({
    meal: meal(),
    entries: [entry(), quick()],
  });
  expect(result.issues).toEqual([]);
  expect(result.ok).toBe(true);
});
it("requires exact revisions and the same subject", () => {
  const original = entry();
  const revised = { ...original, revision: 2 };
  expect(
    validateMealEntries({
      meal: meal(),
      entries: [revised, quick()],
    }).issues.map((i) => i.code),
  ).toContain("unresolved_intake");
  const updated = meal();
  updated.entries = [
    { id: revised.id, revision: 2 },
    { id: quick().id, revision: 1 },
  ];
  expect(
    validateMealEntries({ meal: updated, entries: [revised, quick()] }).ok,
  ).toBe(true);
  expect(
    validateMealEntries({
      meal: updated,
      entries: [{ ...revised, subject: "example:someone-else" }, quick()],
    }).issues.map((i) => i.code),
  ).toContain("subject_mismatch");
  expect(
    validateMealEntries({ meal: meal(), entries: [entry()] }).issues.map(
      (i) => i.code,
    ),
  ).toContain("unresolved_intake");
});
it("rejects duplicated references, extra entries, and multiple revisions in one meal", () => {
  const m = meal();
  m.entries.push({ id: entry().id, revision: 2 });
  expect(validateNutritionRecord(m).ok).toBe(false);
  expect(
    validateMealEntries({ meal: meal(), entries: [entry(), entry(), quick()] })
      .ok,
  ).toBe(false);
  expect(
    validateMealEntries({
      meal: meal(),
      entries: [entry(), quick(), { ...quick(), id: "example:extra" }],
    }).issues.map((i) => i.code),
  ).toContain("unreferenced_intake");
});

it("rejects a meal that uses its own ID as an intake reference", () => {
  const m = meal();
  m.entries = [{ id: m.id, revision: m.revision }];
  expect(validateNutritionRecord(m).issues.map((i) => i.code)).toContain(
    "self_reference",
  );
});

it("preserves zero values, missing values, and the original decimal text", () => {
  const source = foodSchema.parse(load("food"));
  const result = createFoodIntake({
    food: source,
    compositionId: "dry-label",
    consumed: { kind: "serving", amount: 2, servingId: "scoop" },
  });
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  expect(totals(result.value).slice(0, 2)).toEqual([0, "fitdata:not_reported"]);
  expect(Number(totals(result.value)[2])).toBeCloseTo(0.04, 12);
  expect(
    result.value.snapshot.compositions[0]?.nutrients[0]?.value,
  ).toMatchObject({ value: "0" });
});

it("rejects nutrient arithmetic overflow and underflow", () => {
  for (const [value, amount] of [
    [Number.MAX_SAFE_INTEGER, 200],
    [Number.MIN_VALUE, 1],
  ]) {
    const source = food();
    const n = source.compositions[0]?.nutrients[0];
    if (n?.value.kind !== "quantity") throw new Error("Missing nutrient");
    n.value.value = Number(value);
    const result = createFoodIntake({
      food: source,
      compositionId: "as-sold",
      consumed: { kind: "mass", amount, unit: "g" },
    });
    expect(result.issues.map((i) => i.code)).toContain("numeric_range");
  }
});

it("does not share mutable values between derived output and original input fields", () => {
  const source = food();
  const c = source.compositions[0],
    s = source.servings[0];
  if (!c || !s) throw new Error("Missing composition or serving");
  delete s.equivalent;
  c.basis = { kind: "serving", amount: 1, servingId: s.id };
  const intake = calculate(
    { kind: "serving", amount: 2, servingId: s.id },
    source,
  );
  const saved = structuredClone(intake.snapshot);
  if (intake.nutrition.kind !== "calculated") throw new Error("Not calculated");
  intake.nutrition.resolvedAmount.amount = 10;
  for (const n of intake.nutrition.totals) {
    n.nutrient.version = "modified";
    if (n.value.kind === "absent") n.value.reason = "example:modified";
  }
  expect(intake.consumed.amount).toBe(2);
  expect(intake.snapshot).toEqual(saved);
});
