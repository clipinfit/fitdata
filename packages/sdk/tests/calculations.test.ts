import { describe, expect, it } from "vitest";
import { convertQuantity, scaleNutrients } from "../src/index.js";
import { example, findRecord } from "./helpers.js";

describe("calculation contracts", () => {
  it.each([
    [1, "[lb_av]", "kg", 0.45359237],
    [1, "[mi_i]", "m", 1609.344],
    [1, "kcal", "kJ", 4.184],
    [32, "[degF]", "Cel", 0],
    [100, "Cel", "[degF]", 212],
    [0, "Cel", "K", 273.15],
  ])("converts %s %s to %s", (value, from, to, expected) => {
    const result = convertQuantity({ value, from, to });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.value).toBeCloseTo(Number(expected), 10);
  });
  it("conversion inverses preserve representative magnitudes", () => {
    for (const value of [0, 0.1, 1, 23.7, 1000]) {
      const kg = convertQuantity({ value, from: "[lb_av]", to: "kg" });
      if (!kg.ok) throw new Error("Conversion failed");
      const lb = convertQuantity({
        value: kg.value.value,
        from: "kg",
        to: "[lb_av]",
      });
      if (!lb.ok) throw new Error("Conversion failed");
      expect(lb.value.value).toBeCloseTo(value, 10);
    }
  });
  it("does not infer density or accept unknown units", () => {
    expect(convertQuantity({ value: 1, from: "g", to: "mL" }).ok).toBe(false);
    expect(convertQuantity({ value: 1, from: "spoon", to: "g" }).ok).toBe(
      false,
    );
    expect(
      convertQuantity({
        value: 1,
        from: "constructor",
        to: "constructor",
      }).issues.map((issue) => issue.code),
    ).toEqual(["incompatible_units"]);
  });
  it("scales a source label without fabricating absent nutrients", () => {
    const entry = findRecord(example("nutrition").records, "nutrition.intake");
    if (entry.intake.kind !== "food") throw new Error("Expected food intake");
    const composition = entry.intake.snapshot.compositions[0];
    if (composition?.basis.kind !== "mass")
      throw new Error("Expected mass basis");
    if (entry.intake.consumed.kind !== "mass")
      throw new Error("Expected mass consumed");
    const nutrients = composition.nutrients.flatMap((n) =>
      n.value.kind === "quantity"
        ? [{ metric: n.nutrient.id, value: n.value.value, unit: n.value.unit }]
        : [],
    );
    const result = scaleNutrients({
      nutrients,
      basis: { amount: composition.basis.amount, unit: composition.basis.unit },
      consumed: {
        amount: entry.intake.consumed.amount,
        unit: entry.intake.consumed.unit,
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok && entry.intake.nutrition.kind === "calculated") {
      expect(result.value.nutrients).toEqual(
        entry.intake.nutrition.totals.flatMap((n) =>
          n.value.kind === "quantity"
            ? [
                {
                  metric: n.nutrient.id,
                  value: n.value.value,
                  unit: n.value.unit,
                },
              ]
            : [],
        ),
      );
    }
  });
  it("rejects zero portions and unsupported serving conversion", () => {
    expect(
      scaleNutrients({
        nutrients: [],
        basis: { amount: 0, unit: "g" },
        consumed: { amount: 1, unit: "g" },
      }).ok,
    ).toBe(false);
    expect(
      scaleNutrients({
        nutrients: [],
        basis: { amount: 100, unit: "g" },
        consumed: { amount: 1, unit: "serving" },
      }).ok,
    ).toBe(false);
  });
});
