import { error, type ValidationResult } from "@fitdata/core";
import { z } from "zod";

// Reviewed molar masses (g/mol) for explicit mass <-> molar clinical conversions.
export const ANALYTE_MOLAR_MASS: Readonly<Record<string, number>> =
  Object.freeze({
    "fitdata:glucose": 180.156,
    "fitdata:cholesterol_total": 386.654,
    "fitdata:cholesterol_ldl": 386.654,
    "fitdata:cholesterol_hdl": 386.654,
    "fitdata:triglycerides": 885.432,
    "fitdata:creatinine": 113.118,
    "fitdata:urea": 60.056,
    "fitdata:uric_acid": 168.11,
    "fitdata:calcium": 40.078,
    "fitdata:iron": 55.845,
    "fitdata:vitamin_d_25oh": 400.64,
    "fitdata:testosterone": 288.42,
    "fitdata:estradiol": 272.38,
    "fitdata:cortisol": 362.46,
    "fitdata:bilirubin_total": 584.66,
  });

type ConcentrationUnit = {
  kind: "mass" | "molar";
  // Factor to convert to g/L (mass) or mol/L (molar).
  toBasePerLiter: number;
};

const units: Readonly<Record<string, ConcentrationUnit>> = Object.freeze({
  "g/L": { kind: "mass", toBasePerLiter: 1 },
  "g/dL": { kind: "mass", toBasePerLiter: 10 },
  "mg/L": { kind: "mass", toBasePerLiter: 1e-3 },
  "mg/dL": { kind: "mass", toBasePerLiter: 1e-2 },
  "ug/L": { kind: "mass", toBasePerLiter: 1e-6 },
  "ug/dL": { kind: "mass", toBasePerLiter: 1e-5 },
  "ng/mL": { kind: "mass", toBasePerLiter: 1e-6 },
  "ng/dL": { kind: "mass", toBasePerLiter: 1e-8 },
  "pg/mL": { kind: "mass", toBasePerLiter: 1e-9 },
  "mol/L": { kind: "molar", toBasePerLiter: 1 },
  "mmol/L": { kind: "molar", toBasePerLiter: 1e-3 },
  "umol/L": { kind: "molar", toBasePerLiter: 1e-6 },
  "nmol/L": { kind: "molar", toBasePerLiter: 1e-9 },
  "pmol/L": { kind: "molar", toBasePerLiter: 1e-12 },
});

const inputSchema = z.strictObject({
  value: z.number(),
  from: z.string(),
  to: z.string(),
  molarMassGPerMol: z.number().positive().optional(),
});

/**
 * Pure clinical concentration converter.
 * Mass <-> molar conversion requires an explicit molarMassGPerMol (never inferred).
 */
export function convertLabConcentration(input: unknown): ValidationResult<{
  value: number;
  unit: string;
  method: "fitdata:lab_concentration_conversion@1";
}> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: [
        error(
          "invalid_conversion",
          "",
          "Expected finite value, source/target units, and optional positive molarMassGPerMol.",
        ),
      ],
    };
  const { value, from, to, molarMassGPerMol } = parsed.data;
  const src = Object.hasOwn(units, from) ? units[from] : undefined;
  const dst = Object.hasOwn(units, to) ? units[to] : undefined;
  if (!src || !dst)
    return {
      ok: false,
      issues: [
        error(
          "unsupported_lab_unit",
          "",
          "Source or target concentration unit is unsupported.",
        ),
      ],
    };
  if (from === to)
    return {
      ok: true,
      value: {
        value,
        unit: to,
        method: "fitdata:lab_concentration_conversion@1",
      },
      issues: [],
    };

  let out: number;
  if (src.kind === dst.kind) {
    out = (value * src.toBasePerLiter) / dst.toBasePerLiter;
  } else {
    if (molarMassGPerMol === undefined)
      return {
        ok: false,
        issues: [
          error(
            "molar_mass_required",
            "/molarMassGPerMol",
            "Mass-to-molar conversion requires an explicit analyte molarMassGPerMol.",
          ),
        ],
      };
    if (src.kind === "mass") {
      // g/L -> mol/L = (g/L) / (g/mol)
      const gPerL = value * src.toBasePerLiter;
      const molPerL = gPerL / molarMassGPerMol;
      out = molPerL / dst.toBasePerLiter;
    } else {
      // mol/L -> g/L = (mol/L) * (g/mol)
      const molPerL = value * src.toBasePerLiter;
      const gPerL = molPerL * molarMassGPerMol;
      out = gPerL / dst.toBasePerLiter;
    }
  }
  if (!Number.isFinite(out))
    return {
      ok: false,
      issues: [error("numeric_range", "", "Converted value is not finite.")],
    };
  return {
    ok: true,
    value: {
      value: out,
      unit: to,
      method: "fitdata:lab_concentration_conversion@1",
    },
    issues: [],
  };
}
