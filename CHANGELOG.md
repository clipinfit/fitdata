# Changelog

All notable changes to FitData will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and FitData adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
