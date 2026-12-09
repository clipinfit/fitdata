import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  biomarkerSchema,
  findLabTestsByLoinc,
  labResultSchema,
  labTestSchema,
  validateLabRegistry,
} from "../src/index.js";
import {
  biomarker,
  canonicalLabRegistry,
  findByLoinc,
  labTest,
  validateLab,
} from "./helpers.js";

function glucose() {
  return labResultSchema.parse(
    JSON.parse(
      readFileSync(
        new URL(
          "../../../examples/domains/health/glucose-result.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );
}
function firstTest() {
  const test = canonicalLabRegistry.tests[0];
  if (!test) throw new Error("Missing registry test");
  return test;
}

// Independent assertions from the six official LOINC term pages listed in docs.
it.each([
  ["2345-7", "fitdata:glucose", "fitdata:mass_concentration", "mg/dL"],
  ["14749-6", "fitdata:glucose", "fitdata:substance_concentration", "mmol/L"],
  ["2160-0", "fitdata:creatinine", "fitdata:mass_concentration", "mg/dL"],
  [
    "14682-9",
    "fitdata:creatinine",
    "fitdata:substance_concentration",
    "umol/L",
  ],
  [
    "1988-5",
    "fitdata:c_reactive_protein",
    "fitdata:mass_concentration",
    "mg/L",
  ],
  [
    "30522-7",
    "fitdata:c_reactive_protein",
    "fitdata:mass_concentration",
    "mg/L",
  ],
])(
  "retains the reviewed meaning for LOINC %s",
  (code, concept, property, unit) => {
    const tests = findByLoinc(code);
    expect(tests).toHaveLength(1);
    expect(tests[0]?.biomarker.id).toBe(concept);
    expect(tests[0]?.measurement.property).toBe(property);
    expect(tests[0]?.supportedUnits).toContain(unit);
    expect(tests[0]?.externalMappings[0]?.review.sources).toContain(
      `https://loinc.org/${code}`,
    );
  },
);

it("shares a CRP biomarker but preserves high-sensitivity test identity", () => {
  const [ordinary] = findByLoinc("1988-5");
  const [sensitive] = findByLoinc("30522-7");
  expect(ordinary?.biomarker).toEqual(sensitive?.biomarker);
  expect(ordinary?.id).not.toBe(sensitive?.id);
  expect(ordinary?.measurement.method).toEqual({ kind: "unspecified" });
  expect(sensitive?.measurement.method).toEqual({
    kind: "specified",
    code: "fitdata:high_sensitivity",
  });
});

it("resolves pinned definitions and keeps aliases as labels", () => {
  expect(labTest({ id: firstTest().id, version: "missing" })).toBeUndefined();
  const concept = biomarker({ id: "fitdata:glucose", version: "1" });
  expect(concept?.aliases).toContainEqual({
    language: "en",
    text: "Blood sugar",
  });
  expect(findByLoinc("Glucose")).toEqual([]);
});

it("validates the registry and rejects missing biomarker references", () => {
  expect(validateLabRegistry(canonicalLabRegistry).ok).toBe(true);
  expect(
    validateLabRegistry({ ...canonicalLabRegistry, biomarkers: [] }).ok,
  ).toBe(false);
  const changed = structuredClone(canonicalLabRegistry);
  const test = changed.tests[0];
  if (!test) throw new Error("Missing test");
  test.biomarker.version = "missing";
  expect(validateLabRegistry(changed).issues.map((i) => i.code)).toContain(
    "unknown_biomarker",
  );
});

it("rejects conflicting canonical LOINC mappings and duplicate definitions", () => {
  const duplicate = structuredClone(firstTest());
  expect(
    validateLabRegistry({
      ...canonicalLabRegistry,
      tests: [...canonicalLabRegistry.tests, duplicate],
    }).issues.map((i) => i.code),
  ).toContain("duplicate_definition");
  duplicate.id = "custom:another_test";
  expect(
    validateLabRegistry({
      ...canonicalLabRegistry,
      tests: [...canonicalLabRegistry.tests, duplicate],
    }).issues.map((i) => i.code),
  ).toContain("ambiguous_loinc_mapping");
});

it("never admits default ranges into definitions", () => {
  const biomarker = canonicalLabRegistry.biomarkers[0];
  if (!biomarker) throw new Error("Missing biomarker");
  expect(
    biomarkerSchema.safeParse({
      ...biomarker,
      defaultRange: { low: 70, high: 105 },
    }).success,
  ).toBe(false);
  expect(
    labTestSchema.safeParse({ ...firstTest(), referenceRanges: [] }).success,
  ).toBe(false);
});

it("accepts a result without a lab range and adds none", () => {
  const original = { ...glucose(), referenceRanges: [] };
  const result = validateLab(original);
  expect(result.ok).toBe(true);
  if (result.ok && result.value.kind === "health.lab_result")
    expect(result.value.referenceRanges).toEqual([]);
  expect(original.referenceRanges).toEqual([]);
});

it("keeps different laboratory ranges attached to the same test", () => {
  const a = glucose();
  const range = a.referenceRanges[0];
  if (!range) throw new Error("Missing range");
  const b = {
    ...a,
    id: "example:other-result",
    referenceRanges: [
      {
        ...range,
        high: "110",
        source: { system: "example:other-laboratory", id: "report-2" },
      },
    ],
  };
  expect(validateLab(a).ok).toBe(true);
  expect(validateLab(b).ok).toBe(true);
  expect(a.referenceRanges[0]).not.toEqual(b.referenceRanges[0]);
  expect("referenceRanges" in firstTest()).toBe(false);
});

it("rejects molar values on a mass test without performing a conversion", () => {
  const value = {
    ...glucose(),
    value: { kind: "quantity", comparator: "=", value: "5.1", unit: "mmol/L" },
    referenceRanges: [],
  };
  expect(validateLab(value).issues.map((i) => i.code)).toContain("test_unit");
  const correctTest = {
    ...value,
    test: {
      kind: "identified",
      definition: {
        id: "fitdata:glucose_serum_plasma_substance",
        version: "1",
      },
    },
  };
  expect(validateLab(correctTest).ok).toBe(true);
  expect(correctTest.value.value).toBe("5.1");
});

it("checks exact test versions and permitted result kinds", () => {
  const o = glucose();
  expect(
    validateLab({
      ...o,
      test: {
        kind: "identified",
        definition: {
          id: "fitdata:glucose_serum_plasma_mass",
          version: "missing",
        },
      },
    }).issues.map((i) => i.code),
  ).toContain("unknown_test_definition");
  expect(
    validateLab({
      ...o,
      value: { kind: "text", text: "positive" },
      referenceRanges: [],
    }).issues.map((i) => i.code),
  ).toContain("test_value_kind");
  expect(
    validateLab({
      ...o,
      value: { kind: "absent", reason: "fitdata:not_reported" },
      referenceRanges: [],
    }).ok,
  ).toBe(true);
});

it("does not use unreviewed or broader mappings as exact code lookups", () => {
  const registry = structuredClone(canonicalLabRegistry);
  const mapping = registry.tests[0]?.externalMappings[0];
  if (!mapping) throw new Error("Missing mapping");
  mapping.review.status = "unreviewed";
  expect(findLabTestsByLoinc("2345-7", registry)).toEqual([]);
  mapping.review.status = "source_verified";
  mapping.relationship = "broader";
  expect(findLabTestsByLoinc("2345-7", registry)).toEqual([]);
});

it("keeps packaged reference data immutable", () => {
  expect(Object.isFrozen(canonicalLabRegistry)).toBe(true);
  expect(Object.isFrozen(firstTest().supportedUnits)).toBe(true);
});
