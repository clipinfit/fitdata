# FitData Nutrition (`@fitdata/nutrition`)

Nutrition entities (`nutrition.food`, `nutrition.nutrient`, `nutrition.intake`,
`nutrition.meal`, `nutrition.goal`, `nutrition.recipe`, and `nutrition.profile`).
Foods, nutrients, and recipes are versioned; intakes, meals, goals, and profiles
are revisioned. `subject`, `recordedAt`, and `provenance` are optional on
standalone records. Meal and daily rollups use `core.summary`.

Import `validateNutritionRecord`, `validateMealEntries`, `createFoodIntake`,
`canonicalNutrientRegistry`, `getCanonicalNutrient`, and
`CANONICAL_NUTRIENT_VERSION` from `@fitdata/nutrition`. Calculation helpers are
also available via `@fitdata/nutrition/calculations` and the canonical nutrient
registry via `@fitdata/nutrition/registry`. Shared unit conversion lives in
`@fitdata/core`.

Structural JSON Schema is exported as `@fitdata/nutrition/schema.json` with an
immutable `$id`. All nutrition records compose directly into `fitdata` documents.

Schema version: `0.1.0-beta.1`. Canonical nutrient definitions carry independent
content version `"1"`. See the [nutrition specification](SPEC.md),
[entity model RFC](../../docs/design/entity-model-and-naming.md), and
[executable examples](../../examples/domains/nutrition).
