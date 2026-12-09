import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { z } from "zod";
import { HEALTH_SCHEMA_VERSION } from "../src/index.js";
import {
  biomarker,
  canonicalLabRegistry,
  findByLoinc,
  validateLab,
} from "./helpers.js";

const fixture = z
  .object({
    terms: z.array(
      z.object({
        code: z.string(),
        source: z.string(),
        shortName: z.string(),
        component: z.string(),
        property: z.string(),
        timing: z.string(),
        system: z.string(),
        scale: z.string(),
        method: z.string(),
        exampleUcumUnits: z.array(z.string()).min(1),
      }),
    ),
  })
  .parse(
    JSON.parse(
      readFileSync(
        new URL("./fixtures/common-blood-loinc.json", import.meta.url),
        "utf8",
      ),
    ),
  );

const propertyCodes: Readonly<Record<string, string>> = {
  MCnc: "fitdata:mass_concentration",
  SCnc: "fitdata:substance_concentration",
  ACnc: "fitdata:arbitrary_concentration",
  CCnc: "fitdata:catalytic_concentration",
  ArVRat: "fitdata:area_normalized_volume_rate",
  VFr: "fitdata:volume_fraction",
  NCnc: "fitdata:number_concentration",
  EntMeanVol: "fitdata:mean_entity_volume",
  EntMass: "fitdata:entity_mass",
  EntMCnc: "fitdata:entity_mass_concentration",
  DistWidth: "fitdata:distribution_width",
  NFr: "fitdata:number_fraction",
};
const materialCodes: Readonly<Record<string, string[]>> = {
  "Ser/Plas": ["serum", "plasma"],
  "Ser/Plas/Bld": ["serum", "plasma", "blood"],
  Bld: ["blood"],
  RBC: ["erythrocytes"],
};
const methodCodes: Readonly<Record<string, string>> = {
  Calculated: "fitdata:calculated",
  "Direct assay": "fitdata:direct_assay",
  "Automated count": "fitdata:automated_count",
  "Reaction: lactate to pyruvate": "fitdata:ldh_lactate_to_pyruvate",
  "Reaction: pyruvate to lactate": "fitdata:ldh_pyruvate_to_lactate",
  "Creatinine-based formula (CKD-EPI 2021)/1.73 sq M":
    "fitdata:ckd_epi_2021_creatinine_1_73_m2",
};
function test(code: string) {
  const definitions = findByLoinc(code);
  expect(definitions).toHaveLength(1);
  const definition = definitions[0];
  if (!definition) throw new Error(`Missing reviewed definition for ${code}`);
  return definition;
}
function labResult(code: string, unit: string) {
  const definition = test(code);
  return {
    kind: "health.lab_result",
    schemaVersion: HEALTH_SCHEMA_VERSION,
    id: `example:result-${code}`,
    revision: 1,
    subject: "example:person",
    source: { system: "example:laboratory", id: "report-1" },
    test: {
      kind: "identified",
      definition: { id: definition.id, version: definition.version },
    },
    collected: { kind: "date", date: "2026-11-01" },
    status: "final",
    review: "unreviewed",
    raw: { label: definition.names[0]?.text ?? code, value: "1", unit },
    value: { kind: "quantity", comparator: "=", value: "1", unit },
    referenceRanges: [],
  };
}

it.each(fixture.terms)(
  "matches reviewed source axes and units for $code",
  (source) => {
    const definition = test(source.code);
    expect(definition.measurement.property).toBe(
      propertyCodes[source.property],
    );
    expect(definition.measurement.specimens.map((s) => s.code)).toEqual(
      materialCodes[source.system],
    );
    expect(source.timing).toBe("Pt");
    expect(source.scale).toBe("Qn");
    expect(definition.measurement.timing).toBe("fitdata:point_in_time");
    expect(definition.measurement.scale).toBe("quantitative");
    expect(definition.measurement.method).toEqual(
      source.method
        ? { kind: "specified", code: methodCodes[source.method] }
        : { kind: "unspecified" },
    );
    expect(definition.supportedUnits).toEqual(source.exampleUcumUnits);
    expect(definition.externalMappings).toContainEqual(
      expect.objectContaining({
        coding: expect.objectContaining({
          system: "http://loinc.org",
          code: source.code,
          display: source.shortName,
        }),
        relationship: "equivalent",
        review: expect.objectContaining({
          status: "source_verified",
          sources: [source.source],
        }),
      }),
    );
    expect(biomarker(definition.biomarker)?.aliases.length).toBeGreaterThan(0);
    expect(definition.aliases.length).toBeGreaterThan(0);
    const result = validateLab(
      labResult(source.code, source.exampleUcumUnits[0] ?? ""),
    );
    expect(result.ok, JSON.stringify(result.issues)).toBe(true);
    if (result.ok && result.value.kind === "health.lab_result")
      expect(result.value.referenceRanges).toEqual([]);
  },
);

it("keeps calculated, direct, and unspecified LDL methods distinct", () => {
  const definitions = [test("2089-1"), test("13457-7"), test("18262-6")];
  expect(new Set(definitions.map((d) => d.id)).size).toBe(3);
  expect(new Set(definitions.map((d) => d.biomarker.id)).size).toBe(1);
  expect(definitions.map((d) => d.measurement.method)).toEqual([
    { kind: "unspecified" },
    { kind: "specified", code: "fitdata:calculated" },
    { kind: "specified", code: "fitdata:direct_assay" },
  ]);
});
it("keeps free and total thyroid hormones separate", () => {
  expect(test("3024-7").biomarker.id).not.toBe(test("3026-2").biomarker.id);
  expect(test("3051-0").biomarker.id).not.toBe(test("3053-6").biomarker.id);
});
it("keeps total 25-hydroxyvitamin D separate from D3-only results", () => {
  expect(test("62292-8").biomarker).toEqual(test("68438-1").biomarker);
  expect(test("1989-3").biomarker).toEqual(test("14635-7").biomarker);
  expect(test("62292-8").biomarker.id).not.toBe(test("1989-3").biomarker.id);
});
it("does not collapse BUN into urea or bicarbonate into carbon dioxide", () => {
  expect(test("3094-0").biomarker.id).not.toBe(test("3091-6").biomarker.id);
  expect(test("1963-8").biomarker.id).not.toBe(test("2028-9").biomarker.id);
});
it("keeps the eGFR equation and indexed unit explicit", () => {
  const definition = test("98979-8");
  expect(definition.measurement.method).toEqual({
    kind: "specified",
    code: "fitdata:ckd_epi_2021_creatinine_1_73_m2",
  });
  expect(definition.supportedUnits).toEqual(["mL/min/{1.73_m2}"]);
  expect(
    validateLab(labResult("98979-8", "mL/min")).issues.map((i) => i.code),
  ).toContain("test_unit");
});
it("keeps LDH reaction directions separate and omits the discouraged methodless code", () => {
  expect(test("14804-9").measurement.method).not.toEqual(
    test("14805-6").measurement.method,
  );
  expect(findByLoinc("2532-0")).toEqual([]);
});
it.each([
  ["751-8", "770-8"],
  ["731-0", "736-9"],
  ["742-7", "5905-5"],
  ["711-2", "713-8"],
  ["704-7", "706-2"],
])(
  "keeps absolute and relative differential results distinct: %s and %s",
  (absolute, relative) => {
    expect(test(absolute).biomarker).toEqual(test(relative).biomarker);
    expect(test(absolute).measurement.property).toBe(
      "fitdata:number_concentration",
    );
    expect(test(relative).measurement.property).toBe("fitdata:number_fraction");
    expect(
      validateLab(labResult(absolute, "%")).issues.map((i) => i.code),
    ).toContain("test_unit");
    expect(
      validateLab(labResult(relative, "10*3/uL")).issues.map((i) => i.code),
    ).toContain("test_unit");
  },
);
it("preserves the RBC material context for corpuscular indices", () => {
  expect(test("787-2").measurement.specimens.map((s) => s.code)).toEqual([
    "erythrocytes",
  ]);
  expect(test("785-6").measurement.property).toBe("fitdata:entity_mass");
  expect(test("786-4").measurement.property).toBe(
    "fitdata:entity_mass_concentration",
  );
});
it("excludes incorrect vitamin and thyroid candidate codes", () => {
  for (const code of ["2133-7", "14922-9", "2131-1", "14919-5"])
    expect(findByLoinc(code)).toEqual([]);
});
it("contains no default ranges or thresholds on any canonical definition", () => {
  for (const item of [
    ...canonicalLabRegistry.biomarkers,
    ...canonicalLabRegistry.tests,
  ]) {
    for (const key of [
      "referenceRanges",
      "defaultRange",
      "normalRange",
      "low",
      "high",
      "thresholds",
    ])
      expect(key in item).toBe(false);
  }
});
