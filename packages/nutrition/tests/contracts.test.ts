import { readFileSync } from "node:fs";
import { validateCoreRecord } from "@fitdata/core";
import { expect, it } from "vitest";
import { foodSchema, validateNutritionRecord } from "../src/index.js";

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
const food = () => foodSchema.parse(load("food"));

it.each(["food", "nutrient"])(
  "validates the independent %s example",
  (name) => {
    expect(validateNutritionRecord(load(name)).ok).toBe(true);
  },
);
it("validates meal totals through core.summary without inventing food identity", () => {
  const result = validateCoreRecord(load("meal-total"));
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Invalid fixture");
  expect(
    validateCoreRecord({ ...result.value, foodId: "invented:food" }).ok,
  ).toBe(false);
});
it("keeps subject optional on foods and intakes", () => {
  expect(food().subject).toBeUndefined();
  expect(validateNutritionRecord({ ...food(), subject: "person:1" }).ok).toBe(
    true,
  );
  const quick = load("quick-intake") as Record<string, unknown>;
  const { subject: _subject, ...subjectFree } = quick;
  expect(validateNutritionRecord(subjectFree).ok).toBe(true);
});
it("preserves measured zero, explicit absence, and a less-than amount", () => {
  const f = food();
  expect(f.compositions[0]?.nutrients.map((n) => n.value)).toEqual([
    { kind: "quantity", comparator: "=", value: "0", unit: "g" },
    { kind: "absent", reason: "fitdata:not_reported" },
    { kind: "quantity", comparator: "<", value: "0.1", unit: "g" },
  ]);
});
it("keeps the sold and prepared bases separate", () => {
  const f = food();
  expect(f.compositions.map((c) => [c.state, c.basis.kind])).toEqual([
    ["as_sold", "mass"],
    ["prepared", "volume"],
  ]);
});
it("rejects an unresolved serving basis", () => {
  const f = food();
  const c = f.compositions[0];
  if (!c) throw new Error("Missing composition");
  const result = validateNutritionRecord({
    ...f,
    compositions: [
      { ...c, basis: { kind: "serving", amount: 1, servingId: "missing" } },
    ],
  });
  expect(result.issues.map((i) => i.code)).toContain("missing_serving");
});
it("rejects duplicate nutrient identities even across definition versions", () => {
  const f = food();
  const c = f.compositions[0];
  const n = c?.nutrients[0];
  if (!c || !n) throw new Error("Missing nutrient");
  expect(
    validateNutritionRecord({
      ...f,
      compositions: [
        {
          ...c,
          nutrients: [
            n,
            { ...n, nutrient: { ...n.nutrient, version: "different" } },
          ],
        },
      ],
    }).ok,
  ).toBe(false);
});
it("rejects negative amounts and rounded large numeric integers", () => {
  const f = food();
  const c = f.compositions[0];
  const n = c?.nutrients[0];
  if (!c || !n) throw new Error("Missing nutrient");
  for (const value of ["-0.00000000000000001", 9007199254740992]) {
    expect(
      validateNutritionRecord({
        ...f,
        compositions: [
          {
            ...c,
            nutrients: [
              {
                ...n,
                value: { kind: "quantity", comparator: "=", value, unit: "g" },
              },
            ],
          },
        ],
      }).ok,
    ).toBe(false);
  }
});
