import { describe, expect, it } from "vitest";
import { ANALYTE_MOLAR_MASS, convertLabConcentration } from "../src/index.js";
import { validateLab } from "./helpers.js";

describe("lab extended result metadata and concentration conversions", () => {
  it("validates structured range applicability, normalized values, interpretation, and matching", () => {
    const result = validateLab({
      kind: "health.lab_result",
      id: "example:glucose-rich",
      revision: 1,
      test: { kind: "unresolved", label: "Glucose fasting" },
      collected: { kind: "date", date: "2026-11-01" },
      status: "final",
      review: "accepted",
      raw: {
        label: "Glucosa basal",
        value: "92",
        unit: "mg/dL",
        reference: "70 - 99 mg/dL",
      },
      value: { kind: "quantity", comparator: "=", value: 92, unit: "mg/dL" },
      normalized: { comparator: "=", value: "5.11", unit: "mmol/L" },
      interpretation: "optimal",
      matching: { method: "catalog_alias", confidence: 0.98 },
      pageNumber: 2,
      referenceRanges: [
        {
          kind: "numeric",
          purpose: "reference",
          sourceKind: "laboratory",
          source: { system: "example:lab", id: "lab-1" },
          applicability: {
            sex: "all",
            ageMinYears: 18,
            ageMaxYears: 99,
            fasting: true,
            text: "Adult fasting",
          },
          low: 70,
          high: 99,
          lowInclusive: true,
          highInclusive: true,
          unit: "mg/dL",
        },
      ],
    });
    expect(result.ok).toBe(true);

    const badAge = validateLab({
      kind: "health.lab_result",
      id: "example:glucose-bad-age",
      revision: 1,
      test: { kind: "unresolved", label: "Glucose" },
      collected: { kind: "date", date: "2026-11-01" },
      status: "final",
      review: "accepted",
      raw: { label: "Glucose", value: "92" },
      value: { kind: "quantity", comparator: "=", value: 92, unit: "mg/dL" },
      referenceRanges: [
        {
          kind: "numeric",
          purpose: "reference",
          sourceKind: "laboratory",
          source: { system: "example:lab", id: "lab-1" },
          applicability: { ageMinYears: 60, ageMaxYears: 18 },
          low: 70,
          high: 99,
          unit: "mg/dL",
        },
      ],
    });
    expect(badAge.ok).toBe(false);
    if (!badAge.ok)
      expect(
        badAge.issues.some((i) => i.code === "applicability_age_bounds"),
      ).toBe(true);
  });

  it("converts clinical concentrations and refuses mass-molar without explicit molar mass", () => {
    const glucose = convertLabConcentration({
      value: 90.078,
      from: "mg/dL",
      to: "mmol/L",
      molarMassGPerMol: ANALYTE_MOLAR_MASS["fitdata:glucose"],
    });
    expect(glucose.ok).toBe(true);
    if (glucose.ok) expect(glucose.value.value).toBeCloseTo(5.0, 4);

    const missingMolar = convertLabConcentration({
      value: 90,
      from: "mg/dL",
      to: "mmol/L",
    });
    expect(missingMolar.ok).toBe(false);
    if (!missingMolar.ok)
      expect(missingMolar.issues[0]?.code).toBe("molar_mass_required");

    const sameKind = convertLabConcentration({
      value: 15,
      from: "ng/mL",
      to: "ug/L",
    });
    expect(sameKind.ok).toBe(true);
    if (sameKind.ok) expect(sameKind.value.value).toBeCloseTo(15, 6);
  });

  it.each([
    [6200, "/uL", 6.2, "10*3/uL"],
    [6.2, "10*9/L", 6.2, "10*3/uL"],
    [4_920_000, "/uL", 4.92, "10*6/uL"],
    [4.92, "10*12/L", 4.92, "10*6/uL"],
    [0.25, "10*6/uL", 250, "10*3/uL"],
  ])("converts a cell count of %d %s to %d %s", (value, from, expected, to) => {
    const result = convertLabConcentration({ value, from, to });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.value).toBeCloseTo(expected, 9);
      expect(result.value.unit).toBe(to);
    }
  });

  it("does not convert a cell count to a mass or molar concentration", () => {
    for (const [from, to] of [
      ["/uL", "mg/dL"],
      ["mmol/L", "10*9/L"],
    ]) {
      const result = convertLabConcentration({
        value: 1,
        from,
        to,
        molarMassGPerMol: 180.156,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.issues[0]?.code).toBe("incompatible_units");
    }
  });
});
