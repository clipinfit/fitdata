# FitData SDK (`@fitdata/sdk`)

Unified document composition, validation, JSON/JSONL and streaming I/O, history
projection, and offline provider mappers across all four FitData domains:
**Core, Health, Fitness, and Nutrition**.

## Entry points

- `@fitdata/sdk` — `documentSchema`, `validateDocument`, `validateRecord`,
  `validateDocumentCore`, `validateRecordCore`, `parseDocument`,
  `serializeDocument`, `parseJsonLines`, `serializeJsonLines`,
  `parseJsonLinesStream`, `serializeJsonLinesStream`, `currentRecords`,
  `convertQuantity`, `scaleNutrients`, `SUPPORTED_PROFILES`, and
  `SUPPORTED_FORMAT_VERSIONS`.
- `@fitdata/sdk/mappers` — pure offline mappers for Strava API, Garmin
  activities/dailies, decoded FIT, Convex Wearables (events, points, rollups,
  menstrual cycles), Apple HealthKit, Android Health Connect, Hevy CSV,
  Strong CSV, GPX, and Open Food Facts v3.6, plus composable `mapItem`
  single-item mapping.
- `@fitdata/sdk/schema.json` — generated Draft 2020-12 JSON Schema for the unified
  document with immutable `$id`.

Version: `0.1.0-beta.1` (`Apache-2.0`). See the [top-level specification](../../SPEC.md)
and [package architecture](../../docs/design/package-architecture.md).
