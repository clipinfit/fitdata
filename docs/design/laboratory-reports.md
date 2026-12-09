# Complete laboratory reports

Status: implemented in `@fitdata/health` (`0.1.0-beta.1`).

The [complete report example](../../examples/domains/health/complete-report.md)
has 22 observations in eight panels. It includes whole blood, serum, and urine.
All identities, values, and laboratory ranges in that example are invented.
The [full JSON](../../examples/domains/health/complete-report.json) validates
with `validateLabReportGraph`.

## Report structure

A lab report graph contains one `health.lab_report`, its `health.specimen` records, and its `health.lab_result` records.
The report lists exact observation and specimen revisions. Each optional panel
groups observation references under a report-local ID and source display name.
Panels are presentation groups, not canonical test definitions. An observation
can appear in several panels without duplicating its value.

The report can identify the laboratory. Its `issued` and `received` fields accept
the shared time variants, including a date without an invented time of day.
Specimens and observations retain collection time. Each observation can refer to
its specimen when the material is known. An absent specimen reference means the
material was not supplied, not that the result was a blood test.

The report's status describes the source report. Each observation has its own
source status and separate application review state. Corrected data can use new
record revisions, but correction events and report history are not implemented.

## Result states and laboratory ranges

| Source information | FitData representation |
| --- | --- |
| Measured hemoglobin | `value.kind: "quantity"`, decimal string and unit |
| CRP below a reported limit | Quantity with `comparator: "<"`; not zero or missing |
| Urine glucose negative | `value.kind: "category"`; a reported result |
| Test not performed | `value.kind: "absent"` with an explicit reason |
| Blank source cell | Absent value with a reason; `raw.value: ""` preserves the cell |
| Unknown test identity | `test.kind: "unresolved"`; measured value remains available |
| No laboratory range | `referenceRanges: []`; no registry fallback |

A numeric range stores its unit, source, purpose, and supplied bounds. Optional
`lowInclusive` and `highInclusive` preserve explicit boundary semantics. For `<200`,
the example stores `high: "200"` and `highInclusive: false`. Omitted inclusivity
means unknown. Plain interval notation does not justify inventing this detail.
Textual ranges retain narrative or population-dependent source information.

All ranges belong to the individual result. The canonical registry has no default
ranges. Structured population rules and detection-limit metadata remain future
work. The comparator already preserves a reported censored value.

## Urine and other materials

The specimen type is a code with a code-system identifier. It is not a blood-only
enumeration. Urine, saliva, stool, cerebrospinal fluid, and other materials can be
represented. Their observations can contain quantities, categories, text, or
explicit missing values.

The reviewed registry currently covers common blood tests. Representing another
material does not establish a reviewed test catalogue for it. Urine examples use
unresolved source tests until exact definitions and mappings are reviewed. A serum
test definition cannot be reused for a urine result merely because the analyte
name matches. Rich microbiology, pathology, and genomic report structures are
outside the current candidate.

## Validation and package exports

`validateLabReportGraph(input, { labRegistry })` parses the graph and checks each
record against the registry. It checks exact reference revisions, unique records
and panel IDs, report membership, subject consistency, and known specimen/test
compatibility. It rejects supplied results or specimens that the report does not
list. A blood specimen can supply erythrocyte material for corpuscular indices.

The structural schema is exported as `@fitdata/health/schema.json`.
JSON Schema does not resolve reference targets. Run semantic validation as well.
Standalone `validateHealthRecord` still validates one record without a graph.

A closed `fitdata` document (`references: "closed"`) also validates the same graph. No FHIR serialization,
PDF importer, clinical interpretation, or clinical conformance is claimed.

Run `npm run test --workspace=@fitdata/health` for the report checks. The suite
tests dangling references, wrong revisions, specimen mismatches, missing values,
strict range bounds, and the independent JSON Schema. Run `npm run check` for the
workspace and installed-package checks.

The [local report review manifest](../research/biomarker-local-report-review-2026-11-01.json)
records current artifact hashes and the release-label consolidation. Earlier
terminology-review manifests remain historical snapshots. This pass did not add
or approve new terminology mappings.
