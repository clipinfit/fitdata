import { expect, it } from "vitest";
import {
  convertQuantity,
  massUnitSchema,
  volumeUnitSchema,
} from "../src/index.js";

it.each([
  [1, "[oz_av]", "g", 28.349523125],
  [1, "[lb_av]", "[oz_av]", 16],
  [1, "kg", "g", 1000],
  [1, "g", "mg", 1000],
  [1, "mg", "ug", 1000],
  [1, "[cup_us]", "mL", 236.5882365],
  [1, "[cup_m]", "mL", 240],
  [1, "[foz_us]", "mL", 29.5735295625],
  [1, "[foz_br]", "mL", 28.4130625],
  [1, "[tbs_us]", "[tsp_us]", 3],
  [1, "[tbs_m]", "mL", 15],
  [1, "[tsp_m]", "mL", 5],
  [0.25, "L", "mL", 250],
  [60, "kcal", "kJ", 251.04],
  [1, "kJ", "J", 1000],
])("converts %s %s to %s", (value, from, to, expected) => {
  const result = convertQuantity({ value, from, to });
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value.value).toBeCloseTo(Number(expected), 10);
});

it("preserves the input and supports inverse conversion", () => {
  const input = { value: 3.5, from: "[oz_av]", to: "g" };
  const result = convertQuantity(input);
  if (!result.ok) throw new Error("Conversion failed");
  const inverse = convertQuantity({
    value: result.value.value,
    from: "g",
    to: "[oz_av]",
  });
  if (!inverse.ok) throw new Error("Inverse failed");
  expect(inverse.value.value).toBeCloseTo(3.5, 12);
  expect(input).toEqual({ value: 3.5, from: "[oz_av]", to: "g" });
});

it.each(["cup", "oz", "ml", "constructor", "__proto__"])(
  "does not guess the meaning of %s",
  (unit) => {
    expect(convertQuantity({ value: 1, from: unit, to: unit }).ok).toBe(false);
  },
);

it("distinguishes mass ounces from fluid ounces and does not infer density", () => {
  expect(massUnitSchema.safeParse("[foz_us]").success).toBe(false);
  expect(volumeUnitSchema.safeParse("[oz_av]").success).toBe(false);
  for (const [from, to] of [
    ["g", "mL"],
    ["[oz_av]", "[foz_us]"],
    ["g", "kcal"],
  ])
    expect(convertQuantity({ value: 1, from, to }).ok).toBe(false);
});

it.each([NaN, Infinity, "0.10000000000000001"])(
  "requires finite numeric calculation inputs: %s",
  (value) => {
    expect(convertQuantity({ value, from: "g", to: "mg" }).ok).toBe(false);
  },
);
it("rejects overflow, underflow, and unsafe integer arithmetic", () => {
  for (const [value, from, to] of [
    [Number.MAX_VALUE, "kg", "g"],
    [Number.MIN_VALUE, "g", "kg"],
    [Number.MAX_SAFE_INTEGER + 1, "g", "g"],
  ])
    expect(convertQuantity({ value, from, to }).ok).toBe(false);
});
