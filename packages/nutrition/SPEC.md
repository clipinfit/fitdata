# Nutrition draft specification

Schema version: `0.1.0-beta.1`. Status: public beta.
This package defines portable nutrition data. It does not require a particular
food provider, application, database, or subject identifier format.

## Records and ownership

| Record               | Lifecycle  | Meaning                                                                                                                                             |
| -------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nutrition.food`     | `version`  | A version of a generic, branded, restaurant, prepared, or custom food                                                                               |
| `nutrition.nutrient` | `version`  | A versioned nutrient meaning, preferred unit, and external codes                                                                                    |
| `nutrition.intake`   | `revision` | Consumption record, with a food snapshot or directly reported nutrients                                                                             |
| `nutrition.meal`     | `revision` | A named group of exact `nutrition.intake` revisions                                                                                                 |
| `nutrition.goal`     | `revision` | Target nutrient amounts starting on an effective calendar date (`focus`, `status`, `source`, `reason`)                                              |
| `nutrition.recipe`   | `version`  | Multi-ingredient recipe with servings yield, optional cooked yield/factor, and ingredient food references or snapshots                              |
| `nutrition.profile`  | `revision` | Athlete dietary pattern, typed restrictions (`allergy`, `intolerance`, `preference`, `medical`, `suspected_trigger`), strictness, and custom avoids |

`@fitdata/nutrition/registry` exports the reviewed `canonicalNutrientRegistry` (28 core macro- and micronutrients with UCUM preferred units and INFOODS/Open Food Facts external codes). `nutrition.food` supports optional `allergens` (`contains`, `mayContain`), and `nutrition.intake.capture` supports optional `confidence`, `reviewFlags`, and per-item `components`.

Meal and daily rollups without an item breakdown use `core.summary` from `@fitdata/core`.
`subject`, `recordedAt`, and `provenance` are optional on standalone entities; multi-user
or audit profiles require them at the document level. Consumption time and record
creation time can differ. A date-only source stays a date; do not invent a timestamp.

Definition versions and record revisions have different meanings. Store historical
revisions. Allocate a new revision when an intake or meal changes. The library
validates records; it does not enforce database retention or allocate revisions.

## Food identity and composition

A food has localized names, a food type, source references, external identifiers,
servings, and compositions. Optional `brand` preserves a display name. Optional
`derivedFrom` identifies the food version used to create a custom definition.
Custom foods can use an application's namespace and source reference. Access
control and catalogue ownership remain application concerns.

Each composition has a local ID, preparation state, basis, and nutrients. The
states are `raw`, `cooked`, `as_sold`, `prepared`, and `unknown`. Different states
must not share a conversion unless the data explicitly supports it. A basis is
mass, volume, or a named serving. A food can have multiple compositions.

External identifiers do not prove that two products have identical composition.
Preserve provider system, ID, version when available, and retrieval time when
available. Preserve barcodes as strings in `identifiers`. They are identifiers,
not measurements. A new provider response must not overwrite an old food snapshot.

## Units and serving sizes

Shared unit definitions live in `@fitdata/core`. Food mass and volume fields use
explicit, case-sensitive codes from its reviewed subset. Nutrient quantities keep
their own units. Converting a portion does not convert its nutrient values to
another nutrient unit.

| Quantity          | Supported codes                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| Mass              | `kg`, `g`, `mg`, `ug`, `[lb_av]`, `[oz_av]`                                                            |
| Volume            | `L`, `mL`, `[foz_us]`, `[foz_br]`, `[cup_us]`, `[cup_m]`, `[tbs_us]`, `[tsp_us]`, `[tbs_m]`, `[tsp_m]` |
| Energy conversion | `kcal`, `kJ`, `J`                                                                                      |

The codes and factors follow [UCUM](https://ucum.org/ucum), a standard for unit
codes. Mass ounces and fluid ounces differ. US and British fluid ounces differ.
UCUM `[cup_m]` means 240 mL. Represent a 250 mL cup as a named serving equivalent
to 250 mL. Unqualified `cup`, `oz`, and `spoon` are not conversion codes. An adapter
must resolve their source meaning or report the ambiguity. Do not infer it from
the user's locale. Preserve unresolved source text in adapter evidence.

`serving.amount` is the count represented by `serving.equivalent`. Thus two
spoonfuls with an equivalent of 30 g mean one spoonful is 15 g. It does not mean
each spoonful weighs 30 g. Fractional counts are valid. `compositionIds` is required
and identifies the compositions to which that serving applies. A composition that
uses a serving basis must be listed in that serving's `compositionIds`.

Mass and volume conversions require `composition.massVolumeEquivalent` when the
dimensions differ. This field supplies a mass, a volume, and supporting source.
It applies only to that composition. No water density or other default is assumed.
An unweighed serving can be scaled against the same named serving. It cannot be
converted to another serving or physical quantity without an equivalent.

Portion amounts are positive finite JSON numbers, at most `Number.MAX_SAFE_INTEGER`.
Nutrient values also accept decimal strings. Strings preserve source digits and
trailing zeros. The generic shared quantity schema can retain unit codes outside
the converter's subset. That does not establish conversion support or validate a
nutrient's dimensional meaning. The reviewed nutrient registry remains future work.

## Intake and historical snapshots

`intakeEntry.intake` is a discriminated union: its `kind` selects one of two forms.

| Form        | Required data                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `food`      | Full `snapshot`, selected `compositionId`, original `consumed` portion, and `nutrition` result |
| `nutrients` | Display `name` and nutrient `totals`, without invented food identity or quantity               |

The food snapshot is a complete food definition at the time of logging. It includes
food ID/version, names, source references, composition values, and serving sizes.
The original `consumed` portion remains unchanged. A calculated `resolvedAmount`
is separate. For example, 1.5 small pots can remain the entered portion while the
resolved amount is 187.5 g. Later catalogue edits must not alter this record.

`createFoodIntake` parses and copies the input food and portion. It makes no network
request and does not keep a pointer to the caller's catalogue object. Consumers
must persist that snapshot with the intake. Recalculation uses the saved snapshot,
not the current catalogue. Corrections create a new intake revision. A meal must
also get a new revision to select that corrected intake revision.

Food intake nutrition has three explicit forms:

- `calculated`: method `fitdata:food_scaling@1`, resolved amount, and scaled totals.
- `reported`: totals and a source reference. Use this for imported historical totals
  or label values that differ from a fresh calculation, including source rounding.
- `unavailable`: a coded reason. A missing conversion or nutrient value is not zero.

Reported totals are not silently recalculated. Quick entries and imported totals
do not need a food catalogue record. Use `intakeAggregate` when the source only
provides a meal/day summary. Do not create item entries from that summary. Do not
add an aggregate to its constituent intakes when computing daily intake.

Nutrients retain their definition ID/version, unit, method, and optional source.
The model distinguishes measured zero, explicit absence, and inequality bounds.
Omitted nutrients are unknown. The calculator does not substitute salt for sodium,
infer energy from macros, or combine different carbohydrate definitions.

## Calculation contract

`createFoodIntake({ food, compositionId, consumed })` returns a validation result.
A successful result contains the full `food` intake form, ready to put in an entry.
It is exported from the package root and `@fitdata/nutrition/calculations`.

The calculator performs these steps:

1. Validate the food and selected serving/composition references.
2. Resolve serving counts through the saved equivalent, when present.
3. Convert the consumed amount to the resolved basis unit. Use the selected
   composition's mass/volume equivalent only when required.
4. Divide the resolved consumed amount by the resolved basis amount.
5. Multiply each quantitative nutrient by that positive factor. Keep its unit and
   comparator. Mark the result method `calculated`. Retain absent values unchanged.

The implementation uses IEEE-754 numbers, the numeric format used by JavaScript.
It does not apply display rounding. Derived values can contain small floating-point
rounding differences. Source decimal strings and units stay in the snapshot.
The calculator rejects a source decimal string when conversion to a number would
lose its decimal digits. It rejects overflow, underflow to zero, and unsafe integer
results. Use reported or unavailable nutrition when calculation is unsupported;
do not replace the source value with a rounded input to force success.

Semantic validation recalculates `calculated` nutrition. It requires matching
nutrient IDs/versions, units, comparators, and methods. Numeric comparisons allow
a relative tolerance of `1e-12`. Zero must remain zero. Totals may be reordered.
This is a numerical calculation contract, not arbitrary-precision arithmetic.

## Meals and relationships

```mermaid
flowchart LR
  Catalogue[Food version] --> Snapshot[Intake: saved food snapshot]
  Snapshot --> FoodEntry[Food intake revision]
  Quick[Quick nutrient intake revision] --> Meal[Meal revision]
  FoodEntry --> Meal
```

A meal has a name, time, source, and an ordered list of intake references. Each
reference contains an exact `id` and `revision`. Optional `category` is a coding,
so applications can retain custom meal slots and labels. There is no fixed list
of English meal names. Intake entries can also exist without a meal.

The meal owns the relationship. There is no second `mealId` field on an intake
that can disagree with it. A meal has no independent stored nutrient totals in
this draft. The relationship validator does not sum nutrients or guess completeness.

Use `validateNutritionRecord` for record semantics. Use
`validateMealEntries({ meal, entries })` for a complete meal and its referenced
intakes. This second function rejects missing or wrong revisions, duplicate intake
IDs, multiple revisions of one intake, self references, extra unreferenced intakes,
and subject mismatches. It also validates every supplied entry.

The validator resolves one meal, not an entire diary history. Cross-meal assignment,
deletion history, timezone/day grouping, and deduplication across imports remain
future bundle and consumer rules. A meal can cross midnight; no same-date rule is
invented. Consumers must avoid counting the same intake twice across groups.

## Capture provenance and application boundaries

Optional `capture` records how an entry was obtained. It contains a namespaced
`method`, evidence source references, optional algorithm ID/version, and review
state (`unreviewed`, `confirmed`, or `corrected`). Suggested method codes include
`fitdata:manual`, `fitdata:barcode_scan`, `fitdata:meal_photo`,
`fitdata:nutrition_label_photo`, `fitdata:text`, and `fitdata:import`.
These are extensible method codes, not separate dietary record types.

A barcode identifies a lookup route; it does not make nutrient values analytical.
A photo estimate can remain a nutrient-only entry or use a custom food snapshot
when the source provides a meaningful composition and portion. Several identified
foods can be separate entries that cite the same photo evidence. Do not invent
food identity merely because the app displays an item card.

Upload state, image storage credentials, processing jobs, retry counts, quotas,
search indexes, and access control belong to applications. This draft's capture
review field is not a full audit trail. Separate review/correction events,
confidence meaning, uncertainty ranges, and detailed estimate components remain
future work.

## Executable examples and remaining scope

The original synthetic [yogurt](../../examples/domains/nutrition/yogurt.json) has
per-100 g nutrition and several serving sizes. Its
[food intake](../../examples/domains/nutrition/food-intake.json) records 1.5 small
pots: 187.5 g, 112.5 kcal, and 18.75 g protein. The
[meal](../../examples/domains/nutrition/meal.json) links that entry and a
[quick entry](../../examples/domains/nutrition/quick-intake.json).
Example nutrient IDs do not constitute a reviewed registry.

Use the generated `@fitdata/nutrition/schema.json` for structure, then run semantic
and relationship validation. All nutrition records compose directly into unified
`fitdata` documents. Definition versions (`nutrition.food`, `nutrition.nutrient`,
`nutrition.recipe`) remain independent from FitData package releases: canonical
nutrient definitions carry content version `"1"` so pinned references stay stable
across SDK updates.

Geography/regulatory-region label nuances, USDA/MyFitnessPal/MacroFactor format
adapters, and consumer-specific migration flows remain outside this draft.
