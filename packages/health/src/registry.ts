import {
  type DefinitionReference,
  type ValidationIssue,
  validateContract,
} from "@fitdata/core";
import { z } from "zod";
import {
  biomarkerSchema,
  HEALTH_SCHEMA_VERSION,
  type LabTest,
  labTestSchema,
} from "./schema.js";

// Registry contract and lookups. The packaged data lives in ./lab-registry.ts
// so the package root never loads it.

export const labRegistrySchema = z.strictObject({
  kind: z.literal("health.lab_registry"),
  schemaVersion: z.literal(HEALTH_SCHEMA_VERSION),
  version: z.string().min(1),
  biomarkers: z.array(biomarkerSchema).min(1).max(10_000),
  tests: z.array(labTestSchema).max(50_000),
});
export type LabRegistry = z.output<typeof labRegistrySchema>;

type Emit = (issue: ValidationIssue) => void;
const issue = (code: string, path: string, message: string) =>
  ({ code, path, message, severity: "error" }) as const;

/** Checks a test definition on its own, without a registry. */
export function checkLabTestDefinition(
  test: LabTest,
  path: string,
  emit: Emit,
) {
  if (new Set(test.supportedUnits).size !== test.supportedUnits.length)
    emit(
      issue(
        "duplicate_unit",
        `${path}/supportedUnits`,
        "Supported units must be unique.",
      ),
    );
  if (new Set(test.resultKinds).size !== test.resultKinds.length)
    emit(
      issue(
        "duplicate_value_kind",
        `${path}/resultKinds`,
        "Result kinds must be unique.",
      ),
    );
  if (test.resultKinds.includes("quantity") && !test.supportedUnits.length)
    emit(
      issue(
        "missing_test_units",
        `${path}/supportedUnits`,
        "A quantitative test requires reviewed supported units.",
      ),
    );
  if (
    test.preferredUnit !== undefined &&
    !test.supportedUnits.includes(test.preferredUnit)
  )
    emit(
      issue(
        "preferred_unit",
        `${path}/preferredUnit`,
        "The preferred unit must be supported by this test.",
      ),
    );
}

/** Checks that a test definition's biomarker exists in the registry. */
export function checkLabTestBiomarker(
  test: LabTest,
  registry: LabRegistry,
  path: string,
  emit: Emit,
) {
  if (!getBiomarker(test.biomarker, registry))
    emit(
      issue(
        "unknown_biomarker",
        `${path}/biomarker`,
        "The exact biomarker version is missing from the registry.",
      ),
    );
}

export function validateLabRegistry(input: unknown) {
  return validateContract(labRegistrySchema, input, (registry, issues) => {
    const emit = (i: ValidationIssue) => issues.push(i);
    const definitions = new Set<string>();
    for (const item of [...registry.biomarkers, ...registry.tests]) {
      const key = `${item.id}@${item.version}`;
      if (definitions.has(key))
        emit(issue("duplicate_definition", "", `Repeated definition ${key}.`));
      definitions.add(key);
    }
    const equivalentLoinc = new Map<string, string>();
    for (const [index, test] of registry.tests.entries()) {
      const at = `/tests/${index}`;
      checkLabTestDefinition(test, at, emit);
      checkLabTestBiomarker(test, registry, at, emit);
      const seen = new Set<string>();
      for (const [j, mapping] of test.externalMappings.entries()) {
        const key = `${mapping.coding.system}|${mapping.coding.code}`;
        if (seen.has(key))
          emit(
            issue(
              "duplicate_mapping",
              `${at}/externalMappings/${j}`,
              "A test repeats an external code mapping.",
            ),
          );
        seen.add(key);
        if (
          mapping.coding.system === "http://loinc.org" &&
          mapping.relationship === "equivalent"
        ) {
          const owner = equivalentLoinc.get(mapping.coding.code);
          if (owner && owner !== test.id)
            emit(
              issue(
                "ambiguous_loinc_mapping",
                `${at}/externalMappings/${j}`,
                "One LOINC code cannot identify two different canonical test identities in a registry.",
              ),
            );
          equivalentLoinc.set(mapping.coding.code, test.id);
        }
      }
    }
  });
}

export function getBiomarker(
  reference: DefinitionReference,
  registry: LabRegistry,
) {
  return registry.biomarkers.find(
    (b) => b.id === reference.id && b.version === reference.version,
  );
}
export function getLabTest(
  reference: DefinitionReference,
  registry: LabRegistry,
) {
  return registry.tests.find(
    (t) => t.id === reference.id && t.version === reference.version,
  );
}
/** Exact source-verified mappings only. Multiple versions remain explicit. Aliases do not resolve a test. */
export function findLabTestsByLoinc(code: string, registry: LabRegistry) {
  return registry.tests.filter((t) =>
    t.externalMappings.some(
      (m) =>
        m.coding.system === "http://loinc.org" &&
        m.coding.code === code &&
        m.relationship === "equivalent" &&
        m.review.status === "source_verified",
    ),
  );
}
