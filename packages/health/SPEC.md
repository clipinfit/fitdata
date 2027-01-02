# FitData Health Specification

Status: implemented draft (`0.1.0-beta.2`).

`@fitdata/health` models physiological state over time: sleep, status periods,
subjective check-ins, and laboratory analytes, LOINC-mapped test assays,
biological specimens, individual test results, laboratory reports, and explicit
concentration conversions.

Vitals and body metrics (heart rate, HRV, blood pressure, body composition) have
no `health.*` kind. They use `core.measurement`, `core.series`, and
`core.summary` from `@fitdata/core`.

## Record Kinds

| Kind                | Lifecycle  | Purpose                                                                                                                                                                                                          |
| ------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `health.sleep`      | `revision` | One sleep period with `interval`, optional `isNap`, ordered `stages`, and sleep `metrics`                                                                                                                        |
| `health.status`     | `revision` | Physiological state over a period (`injury`, `illness`, `menstrual_phase`, `pregnancy`) with `certainty` (`observed`, `inferred`, `predicted`), cycle fields, `dueDate`, `severity`, and `bodySite`              |
| `health.checkin`    | `revision` | Subjective readiness survey or symptom log with typed `responses` (`scale`, `category`, `boolean`, `text`) and optional aggregate `score`                                                                        |
| `health.biomarker`  | `version`  | Analyte concept with localized names, aliases, description, and optional `molarMassGPerMol`                                                                                                                      |
| `health.lab_test`   | `version`  | Measurable assay pinning biomarker, specimens, timing, scale, method, supported UCUM units, and source-verified LOINC mappings                                                                                   |
| `health.specimen`   | `revision` | Biological sample type, collection time (supporting date-only precision), method, and body site                                                                                                                  |
| `health.lab_result` | `revision` | Single test result preserving `raw` source text, typed `value`, optional `normalized` companion, `interpretation`, `matching` provenance, `pageNumber`, clinical `status`, human `review`, and `referenceRanges` |
| `health.lab_report` | `revision` | Closed or external laboratory report grouping `specimens`, `results`, and optional `panels`                                                                                                                      |

The `lab_` qualifier appears only where the bare noun would be ambiguous inside
the health domain.

## Semantic Rules

- `health.sleep`: stages are ordered, do not overlap, and end within the
  interval. Gaps stay valid.
- `health.status`: the end cannot precede the start when comparable.
- `health.checkin`: item codes are unique; scale `min < max` and
  `min <= value <= max`; the score lies within its declared range.
- `health.lab_test` and identified `health.lab_result`: checked against a lab
  registry. Without a registry, validation fails with `lab_registry_required`.
- `health.lab_report`: reference lists are unique, panel IDs are unique, and
  panel members are listed in the report.

## Reference Ranges and Conversions

- Reference ranges stay on `health.lab_result` records and carry `purpose`
  (`reference`, `decision_limit`, `target`), `sourceKind` (`laboratory`,
  `external`), and optional `applicability` (plain text or structured `sex`,
  `ageMinYears`, `ageMaxYears`, `fasting`, `pregnancy`).
- `convertLabConcentration` performs exact SI scaling and requires an explicit
  `molarMassGPerMol` for mass-to-molar conversions (`ANALYTE_MOLAR_MASS`
  provides reviewed constants for common clinical analytes). It also scales
  number concentrations such as blood cell counts between `/uL`, `10*3/uL`,
  `10*6/uL`, `10*9/L`, and `10*12/L`. A number concentration never converts to a
  mass or molar concentration.
- A registry test accepts only its reviewed units. When a laboratory reports a
  different unit, keep the source text in `raw` and convert the `value` to a
  supported unit.

## Lab Registry

The packaged LOINC registry ships 55 reviewed biomarkers and 87 test
definitions. It is exported as `canonicalLabRegistry` from
`@fitdata/health/lab-registry`, never from the package root, so consumers that
only need sleep, status, or check-ins do not load it.
