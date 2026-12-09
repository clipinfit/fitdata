# Biomarker concepts, tests, and canonical registry

Decision and source review: 2026-11-01. Schema version: `0.1.0-beta.1`.
Package version: `0.1.0-beta.1`. Registry version: `0.1.0-beta.1` (individual
biomarker definitions carry independent content version `"1"`).
The first registry draft contained three concepts and six definitions.
The [expanded common blood-test registry](common-blood-registry.md) now contains
55 concepts and 87 test definitions. Existing definition IDs and versions remain stable.

The user approved separating biomarker concepts from test definitions and building
a small reviewed registry. Laboratory ranges stay on results. Definitions contain
no default numeric values, normal ranges, clinical thresholds, or treatment targets.

Current version policy: see [GOVERNANCE.md](../../GOVERNANCE.md).
Earlier numeric labels in source-review notes were not public releases.

## Record boundaries

`biomarkerConcept` identifies the measured substance or property. It contains a
versioned ID, localized names, aliases, and a short description. Glucose, creatinine,
and C-reactive protein are the initial concepts. A concept has no specimen, method,
preferred unit, or reference range.

`testDefinition` references an exact concept version. It adds measurement property,
permitted specimens, timing, scale, method, result kinds, supported units, a preferred
unit, and reviewed external mappings. An unspecified method means the definition
does not constrain a method. It does not mean every method has equivalent precision
or that a source was reviewed for a particular assay.

For example, glucose measured as mass per volume and glucose measured as substance
amount per volume share a concept but use different test definitions. Ordinary CRP
and high-sensitivity CRP also share a concept and retain separate test definitions.

`labObservation` references the exact test definition and records the actual source
value, unit, qualifier, collection context, source status, and review state. Original
text remains available. Specimen and report records retain their earlier roles.

## Initial reviewed subset

Each mapping was checked against the official term's component, property, timing,
specimen/system, scale, method, and example units. The registry stores the external
LOINC code, its unmodified short display name, mapping relationship, review date,
and primary source URL. FitData record IDs identify versioned registry entries;
LOINC remains the external clinical code system.

| Concept | Test distinction | Supported unit | LOINC |
| --- | --- | --- | --- |
| Glucose | Serum/plasma, mass concentration | `mg/dL` | [2345-7](https://loinc.org/2345-7) |
| Glucose | Serum/plasma, substance concentration | `mmol/L` | [14749-6](https://loinc.org/14749-6) |
| Creatinine | Serum/plasma, mass concentration | `mg/dL` | [2160-0](https://loinc.org/2160-0) |
| Creatinine | Serum/plasma, substance concentration | `umol/L` | [14682-9](https://loinc.org/14682-9) |
| C-reactive protein | Serum/plasma, mass concentration, method unspecified | `mg/L` | [1988-5](https://loinc.org/1988-5) |
| C-reactive protein | Serum/plasma, mass concentration, high-sensitivity method | `mg/L` | [30522-7](https://loinc.org/30522-7) |

All six reviewed terms describe quantitative, point-in-time measurements. The
LOINC term pages supplied the supported unit for each entry. These units are a
reviewed starting subset, not an exhaustive list of all dimensionally valid units.
The preferred unit is a serialization/display convention, not a normal value.
There is no automatic conversion between mass and molar concentration.

The review status is `source_verified`. It records a technical check against the
listed sources. It is not independent clinical approval. No LOINC distribution
release number is claimed; the evidence is the term page and review date. The
initial registry is deliberately small and remains a draft.

Aliases can help find a concept or display a source label. They do not prove that
an observation uses the correct specimen, property, method, or unit. `hs-CRP` is an
alias of the high-sensitivity test, not a reason to merge it with the unspecified
method test. The package performs no automatic alias-to-test matching.

## Range policy

One shared reference-range schema describes laboratory-specific range records.
It does not require one schema per laboratory. A result stores its supplied range
snapshot, source, purpose, unit, and available applicability text.

`referenceRanges: []` is valid. Validation never fills a missing range from the
registry. Different laboratories can attach different ranges to the same test.
Later registry updates cannot rewrite those recorded ranges. Results are not
classified as normal or abnormal by this package.

Definition schemas reject range fields. A numeric range on a result still requires
at least one bound, ordered bounds, and a unit consistent with the result. A
textual range remains possible. Optional bound-inclusivity flags preserve explicit
source inequalities. Structured population conditions remain later work. There are
no numerical ranges in the canonical registry.

## Package API

The registry is packaged JSON, not a hosted database. It is validated once when
loaded and frozen before exposure. Importable functions include:

- `canonicalLabRegistry` from `@fitdata/health/lab-registry`: biomarkers, tests,
  and the registry version. The `@fitdata/health` root never loads it.
- `getBiomarker({id, version}, registry)` and `getLabTest({id, version}, registry)`:
  exact version lookups.
- `findLabTestsByLoinc(code, registry)`: equivalent, source-verified mappings only. Returns all
  matching versions rather than silently choosing one.
- `validateLabRegistry(input)`: structural and internal-reference checks,
  duplicate definitions, unit declarations, and conflicting equivalent mappings.
- `validateHealthRecord(input, { labRegistry })`: validates a record against a
  validated registry. Identified lab tests and results without a registry fail
  with `lab_registry_required`.
- `validateLabReportGraph(input, { labRegistry })`: validates a complete report's
  records, exact references, panel membership, subjects, and known specimen compatibility.

Raw JSON is exported as `@fitdata/health/lab-registry.json`. Applications may use
their own registry containing local concepts and tests, validated with the same
schema. The package does not fetch registries or external terminology services.

An identified result must resolve its exact definition version. The validator
checks supported result kinds and units. An absent result remains valid with a
reason. Source tests that cannot be identified can retain the existing `unresolved`
form. The limited registry does not justify guessing the closest test.

## Example and migration

The current complete examples are:

- [Glucose concept](../../examples/domains/health/biomarker.json).
- [Serum/plasma glucose mass test](../../examples/domains/health/test.json).
- [Glucose result with an invented laboratory range](../../examples/domains/health/glucose-result.json).
- [Complete blood and urine report](../../examples/domains/health/complete-report.md).

The result value and laboratory range are synthetic. Neither is a canonical value
or a medical recommendation. The CRP result example still demonstrates original
comma-decimal text and an inequality.

Draft.1's combined `analyteDefinition` was replaced by the two definition kinds,
`health.biomarker` and `health.lab_test`. The `fitdata` document composes all
health records.

The [LOINC attribution](../../packages/health/LOINC_short_license.txt) ships with
the package. Original clinical descriptions and third-party explanatory prose were
not copied. See the [source review manifest](../research/biomarker-registry-sources-2026-11-01.json).

## Next work

Add external mapping/review examples for local laboratory codes and expand the
registry through source-reviewed entries. Add structured range applicability and
normalization lineage as separate changes. Full UCUM validation, clinical
interpretation, and broad lab catalogue coverage remain outside this slice.
The [report reference](laboratory-reports.md) documents the implemented bundle checks.

## Verification

Verified on 2026-11-01. The biomarker package tests cover source
mapping vectors, exact definition versions, concept/test separation, supported
units and result kinds, missing laboratory ranges, different laboratory ranges,
registry integrity, lookup rules, and immutable packaged reference data.

The full workspace check passed: lint, builds, type checks, schema drift checks,
all package tests, browser bundles, and separate installed-package runtime/type
checks. The package test also checks the shipped registry JSON and LOINC attribution.
The [local report review manifest](../research/biomarker-local-report-review-2026-11-01.json)
records current artifact hashes after release-label consolidation. Earlier review
manifests retain their historical labels and hashes. No commits or remotes were created.
