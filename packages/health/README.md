# FitData health

Sleep, status periods, check-ins, and laboratory records (`health.*`):

- `health.sleep`: one sleep period with stages and sleep metrics.
- `health.status`: injury, illness, menstrual cycle phase, or pregnancy over a period.
- `health.checkin`: readiness surveys and symptom logs.
- `health.biomarker`, `health.lab_test`, `health.specimen`, `health.lab_result`,
  `health.lab_report`: laboratory biomarkers, assays, samples, results, and reports
  with result-specific reference ranges.

Vitals and body metrics use `core.measurement`, `core.series`, and `core.summary`
from `@fitdata/core`.

```ts
import { validateHealthRecord, validateLabReportGraph } from "@fitdata/health";
import { canonicalLabRegistry } from "@fitdata/health/lab-registry";

validateHealthRecord(sleep);
validateHealthRecord(labResult, { labRegistry: canonicalLabRegistry });
validateLabReportGraph(graph, { labRegistry: canonicalLabRegistry });
```

The package root never loads the lab registry. Import `canonicalLabRegistry` from
`@fitdata/health/lab-registry` when you validate identified lab tests or results.
Without a registry, those records fail with `lab_registry_required`. Registry
lookups (`getBiomarker`, `getLabTest`, `findLabTestsByLoinc`) and
`validateLabRegistry` take the registry as an argument.

The packaged registry contains 55 biomarkers and 87 source-verified tests with
aliases, units, and LOINC mappings covering lipids, thyroid, liver,
kidney/electrolytes, vitamins, iron studies, blood counts, glucose, creatinine,
and CRP. Raw JSON is exported as `@fitdata/health/lab-registry.json`. Aliases do
not automatically resolve tests. Definitions carry no default ranges.

Structural JSON Schema is exported as `@fitdata/health/schema.json`. Closed lab
reports also validate natively inside a `fitdata` document (`references: "closed"`).
`subject`, `recordedAt`, and `provenance` are optional on standalone records.

Schema, package, and registry versions are fixed at `0.1.0-beta.1`.

See the [health specification](SPEC.md),
[entity model RFC](../../docs/design/entity-model-and-naming.md),
[registry design](../../docs/design/biomarker-registry.md),
[common blood-test coverage](../../docs/design/common-blood-registry.md),
[glucose result example](../../examples/domains/health/glucose-result.json), and
[complete report example](../../examples/domains/health/complete-report.md).
LOINC attribution is in [LOINC_short_license.txt](LOINC_short_license.txt).
