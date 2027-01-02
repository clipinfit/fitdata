# Changelog

All notable changes to FitData will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and FitData adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Cloud provider DTO mappers in `@fitdata/sdk/mappers`:
  - Oura API v2: `mapOuraWorkouts`, `mapOuraSleep`, `mapOuraHeartRate`,
    `mapOuraDailyActivity`, `mapOuraDailyReadiness`, `mapOuraDailySleep`, and
    `mapOuraDailySpo2`. Deleted sleep documents become `core.tombstone` records.
  - Ultrahuman Partnership API: `mapUltrahumanMetrics`.
  - Google Health API v4: `mapGoogleHealthDataPoints`.
  - Withings API: `mapWithingsMeasureGroups`, `mapWithingsWorkouts`,
    `mapWithingsSleep`, and `mapWithingsActivity`, plus `withingsDecimal` for
    exact measure decoding.
- Core metric codes: `fitdata:heart_rate_walking`, `fitdata:pulse_wave_velocity`,
  `fitdata:bone_mass`, `fitdata:body_water`, `fitdata:body_water_mass`,
  `fitdata:basal_body_temperature`, `fitdata:skin_temperature_deviation`,
  `fitdata:skin_temperature_trend_deviation` (both in `K`),
  `fitdata:running_stance_time_balance`, and `fitdata:running_vertical_ratio`.
- Convex Wearables crosswalk for `@clipin/convex-wearables` 2.1.0: 20 new series
  types mapped, plus `WEARABLES_PROVIDER_SCORE_MAP`,
  `WEARABLES_PROVIDER_SCORE_NAMES`, `WEARABLES_UNMAPPED_SERIES`, and
  `wearablesProviderNamespace`. A test checks the crosswalk against a stored
  copy of the upstream series list.
- `convertLabConcentration` scales number concentrations such as blood cell
  counts between `/uL`, `10*3/uL`, `10*6/uL`, `10*9/L`, and `10*12/L`. A
  conversion to a mass or molar unit returns `incompatible_units`.

### Changed
- `mapWearablesPoints` maps provider-defined scores to the provider namespace
  with the provider's native name. `recovery_score` no longer maps to
  `fitdata:recovery_score`: Oura becomes `oura:readiness_score`, Ultrahuman
  `ultrahuman:recovery_index`, Suunto `suunto:recovery_balance`, and other
  providers `<provider>:recovery_score`. `cardiovascular_age` and
  `breathing_disturbance_index` follow the same rule.
- Unmapped Convex Wearables series types now explain why in the
  `unsupported_series` issue message. `withings_metabolic_age` stays unmapped:
  convex-wearables 2.1.0 stores Withings vascular age (type 155) under it.

### Removed
- `WEARABLES_SERIES_MAP` entries that no Convex Wearables release defines:
  `polar_nightly_recharge`, `water_intake`, `whoop_recovery`, and `whoop_strain`.

## [0.1.0-beta.2] - 2026-12-10

### Added
- Lightweight `@fitdata/sdk/core` subpath backed by `validateDocumentCore` and
  `validateRecordCore` with core JSON/JSONL parse and serialize helpers and zero
  `@fitdata/health/lab-registry` bundle dependency.
- Pure, cycle-safe `stripUndefined` helper in `@fitdata/core` (re-exported from
  `@fitdata/sdk` and `@fitdata/sdk/core`) while keeping `inspectJson` strict by default.
- Standalone routine structure schemas and types in `@fitdata/fitness`:
  `stepsStructureSchema`, `blocksStructureSchema`, and non-recursive
  `timelineStructureSchema` (`StepsStructure`, `BlocksStructure`, `TimelineStructure`).
- Optional portable `id` on `routineCueSchema` with `"duplicate_cue"` uniqueness
  validation in `@fitdata/fitness`.
- Pure timeline and target evaluation helpers in `@fitdata/fitness`:
  `getActiveSegmentAt`, `getActiveCuesAt`, `interpolateRampTarget`,
  `evaluateSegmentTargetAt`, `resolveZoneForValue`, and `resolveTargetWithThreshold`.
- Canonical fitness code constant maps in `@fitdata/fitness`:
  `FITNESS_SPORTS`, `FITNESS_TARGET_BASES`, `FITNESS_METRICS`, and `FITNESS_LEVELS`.
- Wire backwards compatibility: `SUPPORTED_FORMAT_VERSIONS` accepts both
  `"0.1.0-beta.1"` and `"0.1.0-beta.2"` documents.

### Changed
- Raised maximum length of `routineCueSchema.text`, `fitnessRoutineSchema.description`,
  and `fitnessProgramSchema.description` from `512` to `2000` characters (keeping `.min(1)`).

## [0.1.0-beta.1] - 2026-12-09

### Added
- Five publishable packages under Apache-2.0: `@fitdata/core`, `@fitdata/health`,
  `@fitdata/fitness`, `@fitdata/nutrition`, and `@fitdata/sdk`.
- Uniform `domain.noun` record model across 25 canonical kinds with optional
  ownership envelopes, distinct `version` vs `revision` lifecycles, exact decimal
  strings, UCUM unit conversions, and `core.tombstone` deletion history.
- Draft 2020-12 JSON Schemas with immutable `$id` URIs across all five packages.
- Canonical 55-biomarker / 87-test LOINC laboratory registry (`@fitdata/health/lab-registry`)
  and independently versioned canonical nutrient registry (`@fitdata/nutrition`).
- Offline provider mappers (`@fitdata/sdk/mappers`) with single-item `mapItem`,
  caller-controlled `sourceRetention`, and registry-free wearable bundles.
- Header-first JSONL and bounded-memory streaming JSONL I/O (`parseJsonLinesStream`)
  with profile validation and optional `verifyGraph` completion checks.
- 25 language-neutral conformance vectors (`conformance/`) covering structural,
  semantic, and closed-graph invariants.
- `fitdata.dev` documentation site, live validator, and Open Seam brand kit.
