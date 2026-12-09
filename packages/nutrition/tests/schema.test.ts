import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, it } from "vitest";
import { foodSchema, validateNutritionRecord } from "../src/index.js";

it("checks generated food structure independently and keeps semantic checks separate", () => {
  const ajv = new Ajv2020({ strict: false });
  addFormats.default(ajv);
  const check = ajv.compile(
    JSON.parse(
      readFileSync(
        new URL("../schemas/nutrition.schema.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  const food = foodSchema.parse(
    JSON.parse(
      readFileSync(
        new URL(
          "../../../examples/domains/nutrition/food.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );
  expect(check(food), JSON.stringify(check.errors)).toBe(true);
  expect(check({ ...food, unknownField: true })).toBe(false);
  const composition = food.compositions[0];
  if (!composition) throw new Error("Missing composition");
  const dangling = {
    ...food,
    compositions: [
      {
        ...composition,
        basis: { kind: "serving", amount: 1, servingId: "missing" },
      },
    ],
  };
  expect(check(dangling)).toBe(true);
  expect(validateNutritionRecord(dangling).ok).toBe(false);
  for (const name of ["yogurt", "food-intake", "quick-intake", "meal"]) {
    const value: unknown = JSON.parse(
      readFileSync(
        new URL(
          `../../../examples/domains/nutrition/${name}.json`,
          import.meta.url,
        ),
        "utf8",
      ),
    );
    expect(check(value), JSON.stringify(check.errors)).toBe(true);
  }
});
