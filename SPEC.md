# FitData Specification

Status: public beta (`0.1.0-beta.2`).

FitData is an open, vendor-neutral, language-agnostic specification for portable
health (wearables, sleep, subjective health, and clinical laboratory data),
fitness (workouts and timed classes), and nutrition data.

## 1. Core Design Principles

1. **Entities first, ownership optional.** Every entity carries `kind` and `id`.
   `subject`, `recordedAt`, `provenance`, `links`, `media`, `tags`, `notes`, and
   `extensions` are optional on standalone records and enforced via document
   profiles (`fitdata:profile.multi_subject`, `fitdata:profile.audit`).
2. **Distinct `version` and `revision` lifecycles.**
   - `version` (string) identifies reusable blueprints and definitions
     (`health.biomarker`, `health.lab_test`, `fitness.routine`,
     `fitness.program`, `nutrition.food`, `nutrition.nutrient`, `nutrition.recipe`).
     Canonical registry definitions (`health.biomarker`, `nutrition.nutrient`)
     carry independent content versions (e.g. `"1"`) decoupled from FitData
     package releases so unchanged definitions keep stable pinned references.
   - `revision` (positive integer) identifies immutable snapshots and
     corrections of personal records (`core.*`, `health.sleep`,
     `health.status`, `health.checkin`, `health.specimen`, `health.lab_result`,
     `health.lab_report`, `fitness.workout`, `fitness.threshold`,
     `fitness.assignment`, `fitness.profile`, `nutrition.intake`,
     `nutrition.meal`, `nutrition.goal`, `nutrition.profile`).
   - `core.tombstone` deletes revisioned records only; validators MUST reject
     tombstones targeting versioned definition kinds or IDs.
   - Subject identity for a record ID is order-independent across revisions:
     unbound revisions do not erase a previously observed subject.
3. **Uniform `domain.noun` record kinds.** Pattern `^[a-z]+\.[a-z]+(?:_[a-z]+)*$`.
   A snake_case qualifier appears only where the bare noun would be ambiguous
   inside its domain (`health.lab_result`).
4. **Honest precision and units.** Reviewed UCUM unit codes, explicit
   `instant | interval | date` time variants (never inventing midnight
   timestamps), explicit `absent` reasons (never encoding missing values as
   zero), and decimal-string preservation.
5. **Layered conformance.** Draft-2020-12 JSON Schema validates structure.
   Semantic validators enforce units, ranges, monotonicity, and cross-field
   rules. Document validation enforces reference closure, exact version/revision
   pinning, subject isolation, profile requirements, and cycle detection.

## 2. Canonical Record Catalog

| Domain | Record Kinds | Spec |
| --- | --- | --- |
| Core | `core.measurement`, `core.series`, `core.summary`, `core.tombstone` | [packages/core/SPEC.md](packages/core/SPEC.md) |
| Health | `health.sleep`, `health.status`, `health.checkin`, `health.biomarker`, `health.lab_test`, `health.specimen`, `health.lab_result`, `health.lab_report` | [packages/health/SPEC.md](packages/health/SPEC.md) |
| Fitness | `fitness.routine`, `fitness.workout`, `fitness.threshold`, `fitness.program`, `fitness.assignment`, `fitness.profile` | [packages/fitness/SPEC.md](packages/fitness/SPEC.md) |
| Nutrition | `nutrition.food`, `nutrition.nutrient`, `nutrition.intake`, `nutrition.meal`, `nutrition.goal`, `nutrition.recipe`, `nutrition.profile` | [packages/nutrition/SPEC.md](packages/nutrition/SPEC.md) |

## 3. Document Envelope, Profiles, and Streaming

A FitData document declares:
- `format: "fitdata"` and `version` matching an accepted wire format version
  (`SUPPORTED_FORMAT_VERSIONS`, currently `["0.1.0-beta.1", "0.1.0-beta.2"]`;
  within a `0.1.x` or `1.x` line, readers accept prior compatible minor wire
  versions without breaking exact package-release coupling)
- Optional `domainVersions` (`core`, `health`, `fitness`, `nutrition`)
- Optional `profiles` (advisory; unknown optional profiles are ignored) and
  `requiredProfiles` (validators MUST reject unknown required profiles unless
  the caller supplies a custom `profileValidators` handler)
- Optional document-level default `subject` and `producer`
- `references: "closed" | "external"` and optional `externalReferences`
- `records[]`

Every package publishes a Draft 2020-12 JSON Schema with an immutable `$id` URI
of the form `https://fitdata.dev/schemas/<version>/<domain>.schema.json`
(`fitdata`, `core`, `health`, `fitness`, `nutrition`).

Wire formats:
- **JSON** (`parseDocument` / `serializeDocument`) for bounded closed documents.
- **Header-first JSONL** (`parseJsonLines` / `serializeJsonLines`) and
  **bounded-memory streaming JSONL** (`parseJsonLinesStream` /
  `serializeJsonLinesStream`) for large multi-year exports. Streaming enforces
  header and per-record profile checks immediately (`audit`, `multi_subject`,
  `closed_graph` header, duplicate/identity rules) and supports an explicit
  `verifyGraph: true` completion pass for cross-record reference and cycle closure.
- **Chunked series** (`core.series`) carry optional `streamId`, `chunkIndex`,
  and `chunkCount` (`chunkIndex < chunkCount`). Reassemblers group by
  `(subject, streamId)`, order by `chunkIndex`, keep channel layouts consistent,
  preserve gaps rather than interpolating, and apply higher `revision` chunks on
  late corrections.

Supported built-in profiles:
- `fitdata:core`, `fitdata:health`, `fitdata:fitness`, `fitdata:nutrition`
- `fitdata:profile.multi_subject` — requires an effective `subject` on every
  revisioned record.
- `fitdata:profile.audit` — requires document `producer`, plus `recordedAt` and
  `provenance` on every revisioned record.
- `fitdata:profile.closed_graph` — requires `references: "closed"` (enforcing
  resolution of links, provenance inputs, `nutrition.food.derivedFrom`, nutrient
  definitions against document records or the canonical registry, and effective
  `fitness.assignment` overrides for `fitness.workout` `plannedStepId`).

## 4. Conformance & Interoperability

Run `npm run vectors` to validate the language-agnostic conformance suite under
[conformance/](conformance/README.md). External adapters live in
`@fitdata/sdk/mappers` and include Strava API, Garmin activity/daily, Oura API v2,
Ultrahuman Partnership API, Google Health API v4, Withings API, decoded FIT,
Convex Wearables (events, points, rollups, menstrual cycles), Apple HealthKit,
Android Health Connect, Hevy CSV, Strong CSV, GPX, and Open Food Facts v3.6.
