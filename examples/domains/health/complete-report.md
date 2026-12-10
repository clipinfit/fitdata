# Complete synthetic laboratory report

This example has 22 observations in eight panels, with whole blood, serum, and urine.
All identities, values, and laboratory ranges are invented. None are registry defaults.

[Complete FitData JSON](complete-report.json).
[Report structure and validation](../../../docs/design/laboratory-reports.md).

Vitamin B12 was not performed because the sample was insufficient.
Folate was listed with a blank value. LDL has no supplied range.
Urine negatives and CRP below a reported limit are present results.
Urine tests retain unresolved identities because they have no reviewed registry definition yet.

The common release placeholder is `0.1.0-beta.2`. Definition references use their own data versions.

## Blood Count

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Hemoglobin, blood, mass concentration | 14.8 | g/dL | 12.5–17.2 | Reviewed definition |
| Hematocrit, blood, volume fraction, automated count | 44.0 | % | 38–52 | Reviewed definition |
| White blood cells, blood, number concentration, automated count | 5.7 | 10*3/uL | 4.0–10.5 | Reviewed definition |
| Platelets, blood, number concentration, automated count | 235 | 10*3/uL | 145–410 | Reviewed definition |
| Mean corpuscular volume, red blood cells, mean cell volume, automated count | 88 | fL | 80–100 | Reviewed definition |

## Lipids

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Total cholesterol, serum/plasma, mass concentration | 172 | mg/dL | <200 | Reviewed definition |
| HDL cholesterol, serum/plasma, mass concentration | 52 | mg/dL | >40 | Reviewed definition |
| LDL cholesterol, serum/plasma, mass concentration, calculated | 94 | mg/dL | Not supplied | Reviewed definition |
| Triglycerides, serum/plasma, mass concentration | 128 | mg/dL | <150 | Reviewed definition |

## Kidney

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Serum/plasma creatinine, mass concentration | 0.98 | mg/dL | 0.65–1.25 | Reviewed definition |
| Urea, serum/plasma, mass concentration | 31 | mg/dL | 18–48 | Reviewed definition |

## Liver

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Alanine aminotransferase, serum/plasma, catalytic concentration | 24 | U/L | 8–45 | Reviewed definition |
| Aspartate aminotransferase, serum/plasma, catalytic concentration | 21 | U/L | <35 | Reviewed definition |

## Thyroid

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Thyrotropin, serum/plasma, arbitrary concentration | 1.7 | m[IU]/L | 0.4–4.5 | Reviewed definition |
| Free thyroxine, serum/plasma, molar concentration | 15.2 | pmol/L | 10–22 | Reviewed definition |

## Vitamins

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| 25-hydroxyvitamin D total (D2 + D3), serum/plasma, mass concentration | 32 | ng/mL | 25–95 | Reviewed definition |
| Vitamin B12 (cobalamins), serum/plasma, mass concentration | Missing: insufficient sample | pg/mL | Not supplied | Reviewed definition |
| Folate, serum/plasma, mass concentration | Missing: not reported | ng/mL | Not supplied | Reviewed definition |

## Inflammation

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Serum/plasma CRP, mass concentration | <0.10 | mg/L | <5 | Reviewed definition |

## Urinalysis

| Result | Reported value | Unit | Laboratory range | Test identity |
| --- | --- | --- | --- | --- |
| Glucose, urine dipstick | Negative | Not supplied | Negative | Unresolved |
| Protein, urine dipstick | Negative | Not supplied | Negative | Unresolved |
| pH, urine | 6.5 | [pH] | 5.0–8.0 | Unresolved |
