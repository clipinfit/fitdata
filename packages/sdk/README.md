# FitData SDK (`@fitdata/sdk`)

Unified document composition, validation, JSON/JSONL and streaming I/O, history
projection, and offline provider mappers across all four FitData domains:
**Core, Health, Fitness, and Nutrition**.

## Entry points

- `@fitdata/sdk` — `documentSchema`, `validateDocument`, `validateRecord`,
  `validateDocumentCore`, `validateRecordCore`, `parseDocument`,
  `serializeDocument`, `parseJsonLines`, `serializeJsonLines`,
  `parseJsonLinesStream`, `serializeJsonLinesStream`, `currentRecords`,
  `convertQuantity`, `scaleNutrients`, `stripUndefined`, `SUPPORTED_PROFILES`,
  and `SUPPORTED_FORMAT_VERSIONS`.
- `@fitdata/sdk/core` — registry-free entry point backed by
  `validateDocumentCore` / `validateRecordCore` with core JSON/JSONL parsing,
  serialization, and `stripUndefined` without bundling the 208 KB LOINC lab
  registry (`@fitdata/health/lab-registry`).
- `@fitdata/sdk/mappers` — pure offline mappers for Strava API, Garmin
  activities/dailies, Oura API v2, Ultrahuman Partnership API, Google Health
  API v4, Withings API, decoded FIT, Convex Wearables (events, points, rollups,
  menstrual cycles), Apple HealthKit, Android Health Connect, Hevy CSV,
  Strong CSV, GPX, and Open Food Facts v3.6, plus composable `mapItem`
  single-item mapping.
- `@fitdata/sdk/schema.json` — generated Draft 2020-12 JSON Schema for the unified
  document with immutable `$id`.

Version: `0.1.0-beta.2` (`Apache-2.0`). See the [top-level specification](../../SPEC.md)
and [package architecture](../../docs/design/package-architecture.md).
