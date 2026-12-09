# Common blood-test registry coverage

Reviewed: 2026-11-01. Registry version: `0.1.0-beta.1`. Package version:
`0.1.0-beta.1`. Health schema version: `0.1.0-beta.1` (individual biomarker
definitions carry independent content version `"1"`).

The registry contains 55 concepts and 87 test definitions.
This expansion adds 52 concepts and 81 tests. The original three concepts
and six definitions remain unchanged, including their IDs and definition versions.

## Coverage summary

| Group | Added concepts | Added tests |
| --- | --- | --- |
| Lipids | 6 | 13 |
| Thyroid | 5 | 9 |
| Liver and protein markers | 9 | 12 |
| Kidney and electrolytes | 11 | 16 |
| Vitamins | 4 | 8 |
| Iron studies | 2 | 3 |
| Blood counts | 15 | 20 |

The initial glucose, creatinine, and CRP definitions remain available in addition
to these groups. This is a common-test subset; it does not claim every blood test,
specimen, assay, unit representation, or panel definition.

## Review and semantic distinctions

Every added mapping was checked against its primary LOINC term for component,
property, timing, system, scale, method, active status, and example UCUM units.
The [source manifest](../research/biomarker-common-blood-tests-2026-11-01.json)
contains the reviewed facts and source-content hashes. External short names are
preserved. FitData names and aliases are authored labels. Aliases are not automatic
test-identification rules. The existing LOINC attribution ships with the package.

- LDL tests retain unspecified, calculated, and direct-assay methods. No specific
  LDL equation is inferred from the generic calculated term.
- Free T4 and free T3 remain distinct from total T4 and total T3.
- Direct-reacting bilirubin is not renamed to a conjugated-only bilirubin test.
- Urea nitrogen and urea remain separate. No conversion between them is performed.
- Bicarbonate and carbon dioxide remain separate concepts.
- The eGFR definition records the creatinine-based CKD-EPI 2021 method and the
  unit indexed to 1.73 m2. The package imports such results; it does not calculate eGFR.
- Total 25-hydroxyvitamin D means D2 plus D3. D3-only measurements are separate.
- Corpuscular indices retain the LOINC RBC material/system instead of being
  rewritten to serum or plasma. Blood specimens and measured cell populations
  need further graph-level validation in a later change.
- Differential counts distinguish absolute number concentrations from fractions
  of leukocytes. Relative-test labels and external identities preserve that denominator.
- LDH uses the two active reaction-specific terms. The methodless term
  [2532-0](https://loinc.org/2532-0) is discouraged and is not added.

Units are the reviewed example UCUM subset from each term. Alternate valid units
can be added through a separate review; support is not inferred from matching
labels. Preferred units are representation conventions, not physiological values.

## Range policy

No concept or test contains a default range, threshold, or normal value. Laboratory
ranges remain attached to individual observations with their source. A result can
use `referenceRanges: []`, and validation leaves it empty. The package does not
classify results or supply absent laboratory ranges.

## Reviewed test definitions

### Lipids

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Total cholesterol, serum/plasma, mass concentration | `mg/dL` | Unspecified | [2093-3](https://loinc.org/2093-3) |
| Total cholesterol, serum/plasma, molar concentration | `mmol/L` | Unspecified | [14647-2](https://loinc.org/14647-2) |
| HDL cholesterol, serum/plasma, mass concentration | `mg/dL` | Unspecified | [2085-9](https://loinc.org/2085-9) |
| HDL cholesterol, serum/plasma, molar concentration | `mmol/L` | Unspecified | [14646-4](https://loinc.org/14646-4) |
| LDL cholesterol, serum/plasma, mass concentration | `mg/dL` | Unspecified | [2089-1](https://loinc.org/2089-1) |
| LDL cholesterol, serum/plasma, mass concentration, calculated | `mg/dL` | Calculated | [13457-7](https://loinc.org/13457-7) |
| LDL cholesterol, serum/plasma, molar concentration, calculated | `mmol/L` | Calculated | [39469-2](https://loinc.org/39469-2) |
| LDL cholesterol, serum/plasma, mass concentration, direct assay | `mg/dL` | Direct assay | [18262-6](https://loinc.org/18262-6) |
| LDL cholesterol, serum/plasma, molar concentration, direct assay | `mmol/L` | Direct assay | [69419-0](https://loinc.org/69419-0) |
| Triglycerides, serum/plasma, mass concentration | `mg/dL` | Unspecified | [2571-8](https://loinc.org/2571-8) |
| Triglycerides, serum/plasma, molar concentration | `mmol/L` | Unspecified | [14927-8](https://loinc.org/14927-8) |
| VLDL cholesterol, serum/plasma, mass concentration, calculated | `mg/dL` | Calculated | [13458-5](https://loinc.org/13458-5) |
| Non-HDL cholesterol, serum/plasma, mass concentration | `mg/dL` | Unspecified | [43396-1](https://loinc.org/43396-1) |

### Thyroid

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Thyrotropin, serum/plasma, arbitrary concentration | `m[IU]/L` | Unspecified | [3016-3](https://loinc.org/3016-3) |
| Free thyroxine, serum/plasma, mass concentration | `ng/dL` | Unspecified | [3024-7](https://loinc.org/3024-7) |
| Free thyroxine, serum/plasma, molar concentration | `pmol/L` | Unspecified | [14920-3](https://loinc.org/14920-3) |
| Free triiodothyronine, serum/plasma, mass concentration | `pg/mL` | Unspecified | [3051-0](https://loinc.org/3051-0) |
| Free triiodothyronine, serum/plasma, molar concentration | `pmol/L` | Unspecified | [14928-6](https://loinc.org/14928-6) |
| Total thyroxine, serum/plasma, mass concentration | `ug/dL` | Unspecified | [3026-2](https://loinc.org/3026-2) |
| Total thyroxine, serum/plasma, molar concentration | `nmol/L` | Unspecified | [14921-1](https://loinc.org/14921-1) |
| Total triiodothyronine, serum/plasma, mass concentration | `ng/dL` | Unspecified | [3053-6](https://loinc.org/3053-6) |
| Total triiodothyronine, serum/plasma, molar concentration | `nmol/L` | Unspecified | [14930-2](https://loinc.org/14930-2) |

### Liver and protein markers

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Alanine aminotransferase, serum/plasma, catalytic concentration | `U/L` | Unspecified | [1742-6](https://loinc.org/1742-6) |
| Aspartate aminotransferase, serum/plasma, catalytic concentration | `U/L` | Unspecified | [1920-8](https://loinc.org/1920-8) |
| Alkaline phosphatase, serum/plasma, catalytic concentration | `U/L` | Unspecified | [6768-6](https://loinc.org/6768-6) |
| Gamma-glutamyl transferase, serum/plasma, catalytic concentration | `U/L` | Unspecified | [2324-2](https://loinc.org/2324-2) |
| Total bilirubin, serum/plasma, mass concentration | `mg/dL` | Unspecified | [1975-2](https://loinc.org/1975-2) |
| Total bilirubin, serum/plasma, molar concentration | `umol/L` | Unspecified | [14631-6](https://loinc.org/14631-6) |
| Direct-reacting bilirubin, serum/plasma, mass concentration | `mg/dL` | Unspecified | [1968-7](https://loinc.org/1968-7) |
| Direct-reacting bilirubin, serum/plasma, molar concentration | `umol/L` | Unspecified | [14629-0](https://loinc.org/14629-0) |
| Albumin, serum/plasma, mass concentration | `g/dL` | Unspecified | [1751-7](https://loinc.org/1751-7) |
| Total protein, serum/plasma, mass concentration | `g/dL` | Unspecified | [2885-2](https://loinc.org/2885-2) |
| Lactate dehydrogenase, serum/plasma, catalytic concentration, lactate-to-pyruvate reaction | `U/L` | Reaction: lactate to pyruvate | [14804-9](https://loinc.org/14804-9) |
| Lactate dehydrogenase, serum/plasma, catalytic concentration, pyruvate-to-lactate reaction | `U/L` | Reaction: pyruvate to lactate | [14805-6](https://loinc.org/14805-6) |

### Kidney and electrolytes

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Urea nitrogen, serum/plasma, mass concentration | `mg/dL` | Unspecified | [3094-0](https://loinc.org/3094-0) |
| Urea nitrogen, serum/plasma, molar concentration | `mmol/L` | Unspecified | [14937-7](https://loinc.org/14937-7) |
| Urea, serum/plasma, mass concentration | `mg/dL` | Unspecified | [3091-6](https://loinc.org/3091-6) |
| Urea, serum/plasma, molar concentration | `mmol/L` | Unspecified | [22664-7](https://loinc.org/22664-7) |
| Glomerular filtration rate, serum/plasma/blood, area-normalized volume rate, CKD-EPI 2021 creatinine equation, indexed to 1.73 m2 | `mL/min/{1.73_m2}` | Creatinine-based formula (CKD-EPI 2021)/1.73 sq M | [98979-8](https://loinc.org/98979-8) |
| Sodium, serum/plasma, molar concentration | `mmol/L` | Unspecified | [2951-2](https://loinc.org/2951-2) |
| Potassium, serum/plasma, molar concentration | `mmol/L` | Unspecified | [2823-3](https://loinc.org/2823-3) |
| Chloride, serum/plasma, molar concentration | `mmol/L` | Unspecified | [2075-0](https://loinc.org/2075-0) |
| Bicarbonate, serum/plasma, molar concentration | `mmol/L` | Unspecified | [1963-8](https://loinc.org/1963-8) |
| Carbon dioxide, serum/plasma, molar concentration | `mmol/L` | Unspecified | [2028-9](https://loinc.org/2028-9) |
| Total calcium, serum/plasma, mass concentration | `mg/dL` | Unspecified | [17861-6](https://loinc.org/17861-6) |
| Total calcium, serum/plasma, molar concentration | `mmol/L` | Unspecified | [2000-8](https://loinc.org/2000-8) |
| Magnesium, serum/plasma, mass concentration | `mg/dL` | Unspecified | [19123-9](https://loinc.org/19123-9) |
| Magnesium, serum/plasma, molar concentration | `mmol/L` | Unspecified | [2601-3](https://loinc.org/2601-3) |
| Phosphate, serum/plasma, mass concentration | `mg/dL` | Unspecified | [2777-1](https://loinc.org/2777-1) |
| Phosphate, serum/plasma, molar concentration | `mmol/L` | Unspecified | [14879-1](https://loinc.org/14879-1) |

### Vitamins

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Vitamin B12 (cobalamins), serum/plasma, mass concentration | `pg/mL` | Unspecified | [2132-9](https://loinc.org/2132-9) |
| Vitamin B12 (cobalamins), serum/plasma, molar concentration | `pmol/L` | Unspecified | [14685-2](https://loinc.org/14685-2) |
| Folate, serum/plasma, mass concentration | `ng/mL` | Unspecified | [2284-8](https://loinc.org/2284-8) |
| Folate, serum/plasma, molar concentration | `nmol/L` | Unspecified | [14732-2](https://loinc.org/14732-2) |
| 25-hydroxyvitamin D total (D2 + D3), serum/plasma, mass concentration | `ng/mL` | Unspecified | [62292-8](https://loinc.org/62292-8) |
| 25-hydroxyvitamin D total (D2 + D3), serum/plasma, molar concentration | `nmol/L` | Unspecified | [68438-1](https://loinc.org/68438-1) |
| 25-hydroxyvitamin D3, serum/plasma, mass concentration | `ng/mL` | Unspecified | [1989-3](https://loinc.org/1989-3) |
| 25-hydroxyvitamin D3, serum/plasma, molar concentration | `nmol/L` | Unspecified | [14635-7](https://loinc.org/14635-7) |

### Iron studies

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Ferritin, serum/plasma, mass concentration | `ng/mL` | Unspecified | [2276-4](https://loinc.org/2276-4) |
| Iron, serum/plasma, mass concentration | `ug/dL` | Unspecified | [2498-4](https://loinc.org/2498-4) |
| Iron, serum/plasma, molar concentration | `umol/L` | Unspecified | [14798-3](https://loinc.org/14798-3) |

### Blood counts

| Test | Unit | Method | LOINC |
| --- | --- | --- | --- |
| Hemoglobin, blood, mass concentration | `g/dL` | Unspecified | [718-7](https://loinc.org/718-7) |
| Hematocrit, blood, volume fraction, automated count | `%` | Automated count | [4544-3](https://loinc.org/4544-3) |
| Red blood cells, blood, number concentration, automated count | `10*6/uL` | Automated count | [789-8](https://loinc.org/789-8) |
| White blood cells, blood, number concentration, automated count | `10*3/uL` | Automated count | [6690-2](https://loinc.org/6690-2) |
| Platelets, blood, number concentration, automated count | `10*3/uL` | Automated count | [777-3](https://loinc.org/777-3) |
| Mean corpuscular volume, red blood cells, mean cell volume, automated count | `fL` | Automated count | [787-2](https://loinc.org/787-2) |
| Mean corpuscular hemoglobin, red blood cells, mass per cell, automated count | `pg` | Automated count | [785-6](https://loinc.org/785-6) |
| Mean corpuscular hemoglobin concentration, red blood cells, cell mass concentration, automated count | `g/dL` | Automated count | [786-4](https://loinc.org/786-4) |
| Red cell distribution width, blood, distribution width, automated count | `%` | Automated count | [788-0](https://loinc.org/788-0) |
| Mean platelet volume, blood, mean cell volume, automated count | `fL` | Automated count | [32623-1](https://loinc.org/32623-1) |
| Neutrophils, blood, number concentration, automated count | `10*3/uL` | Automated count | [751-8](https://loinc.org/751-8) |
| Neutrophils, blood, number fraction of leukocytes, automated count | `%` | Automated count | [770-8](https://loinc.org/770-8) |
| Lymphocytes, blood, number concentration, automated count | `10*3/uL` | Automated count | [731-0](https://loinc.org/731-0) |
| Lymphocytes, blood, number fraction of leukocytes, automated count | `%` | Automated count | [736-9](https://loinc.org/736-9) |
| Monocytes, blood, number concentration, automated count | `10*3/uL` | Automated count | [742-7](https://loinc.org/742-7) |
| Monocytes, blood, number fraction of leukocytes, automated count | `%` | Automated count | [5905-5](https://loinc.org/5905-5) |
| Eosinophils, blood, number concentration, automated count | `10*3/uL` | Automated count | [711-2](https://loinc.org/711-2) |
| Eosinophils, blood, number fraction of leukocytes, automated count | `%` | Automated count | [713-8](https://loinc.org/713-8) |
| Basophils, blood, number concentration, automated count | `10*3/uL` | Automated count | [704-7](https://loinc.org/704-7) |
| Basophils, blood, number fraction of leukocytes, automated count | `%` | Automated count | [706-2](https://loinc.org/706-2) |

## Verification

The registry expansion added coverage for 81 independently
recorded primary-source vectors, end-to-end validation without ranges for every
new mapping, and explicit cases for the distinctions above. The unit checks reject
percentages on absolute differential counts and unindexed units on the indexed
eGFR test. Tests also protect the original definitions and the no-default-range policy.

The full workspace check also passed: lint, builds, type checks, schema drift,
all tests, browser bundles, and isolated package installation/runtime/type checks.
Existing definitions, source artifact hashes, documentation links, and package
lockfile consistency were verified. No commits or remotes were created.

Run `npm run test --workspace=@fitdata/health` for these checks. Run
`npm run check` for the full workspace, generated schemas, browser bundles, and
installed-package checks.

The source reader can refresh explicitly selected primary metadata:

```sh
python3 tools/research/review-loinc.py 2093-3 3016-3 718-7 --out /tmp/fitdata-loinc-review.json
```

Refreshing evidence does not automatically approve or replace registry mappings.
The review worklist explicitly selected each component, method, and material.
No clinical explanatory text or laboratory ranges were copied from the source pages.

## Remaining work

Broader units and unit aliases, unautomated/manual blood counts, reticulocytes,
thyroid antibodies, coagulation, additional vitamins, and other clinical panels
can be added as separate reviewed slices. Registry vocabulary groups remain future
work. [Report panels and specimen/reference checks](laboratory-reports.md) now exist
in the domain bundle. Structured ratio denominators remain a schema-design follow-up.
Existing unresolved source tests remain valid without inventing a match or a range.
