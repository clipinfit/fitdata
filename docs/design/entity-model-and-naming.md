# Entity model and kind naming

Status: implemented draft (`0.1.0-beta.1`). See [SPEC.md](../../SPEC.md) and
[GOVERNANCE.md](../../GOVERNANCE.md) for current versioning and release policy.

## Problem

The current drafts in `packages/sdk`, `packages/fitness`, `packages/nutrition`, and
`packages/biomarkers` evolved separately and introduced three structural problems:

1. **Mandatory `subject` on every live record.** The core envelope requires `subject`,
   `recordedAt`, and `provenance` on every record. Standalone entities and single-user
   exports must invent placeholder subjects. Reusable entities had to break out of the
   envelope and add `*Definition` record kinds (`foodDefinition`, `testDefinition`, and
   the proposed `classDefinition`).
2. **Inconsistent `kind` naming.** Top-level kinds mix single words (`sleep`, `meal`,
   `food`, `workout`), camelCase compounds (`trainingPlan`, `dailySummary`), redundant
   suffixes (`nutritionEntry`, `intakeEntry`, `foodDefinition`, `biomarkerConcept`,
   `labReportBundle`), and inconsistent domain prefixes (`labResult` vs `specimen`).
3. **Overlapping entity boundaries.**
   - `activity` and `workout` split one performed exercise session by source style.
   - `trainingPlan` and a reusable class template split one prescribed session by whether
     a person is attached.
   - `aggregate`, `dailySummary`, and `intakeAggregate` split rolled-up totals across
     three kinds.

## Design principles

### 1. Entities first, ownership optional

A specification describes domain entities, not user-owned database rows.

- `kind` and `id` are required on every entity.
- `subject`, `recordedAt`, `provenance`, `links`, and `extensions` are **optional**
  on every entity.
- A document may declare a default `subject` for single-person exports so records do
  not repeat it.
- Strict consumer contexts (multi-user stores, clinical pipelines, audit logs) enforce
  required `subject` or `provenance` through **document profiles**, not by baking
  account ownership into core entity schemas.

### 2. Distinct `version` and `revision` lifecycles

Versioning stays separate from ownership:

- **`version`** (string) identifies a release of a reusable entity or catalogue concept
  (`health.biomarker`, `health.lab_test`, `fitness.routine`, `nutrition.food`,
  `nutrition.nutrient`). Updating a food or routine creates a new version without rewriting
  historical references.
- **`revision`** (positive integer) identifies a correction to a recorded event or
  personal state (`core.measurement`, `health.lab_result`, `health.lab_report`,
  `fitness.workout`, `nutrition.intake`).

References pin either `{ id, version }` or `{ id, revision }`.

### 3. Uniform `domain.noun` kind convention

Every top-level entity `kind` follows one syntax:

```text
<domain>.<noun>
```

Rules:

- Pattern: `^[a-z]+\.[a-z]+(?:_[a-z]+)*$`.
- `<domain>` is one of `core`, `health`, `fitness`, or `nutrition`.
- `<noun>` is a lowercase English noun. A snake_case qualifier is allowed only when
  the bare noun would be ambiguous inside its domain (`health.lab_result`).
- No camelCase compounds, no nouns that repeat the domain
  (`nutrition.nutrition_goal` is invalid), and no redundant wrapper suffixes
  (`Entry`, `Definition`, `Concept`, `Bundle`).
- Nested discriminated unions inside an entity keep short single-word tags (such as
  `exact`, `range`, `relative`, `ramp`, `completed`, `partial`, `skipped`).

### 4. One canonical entity per concept

Merge kinds that differ only by source dialect, ownership, or container shape:

- **`activity` + `workout` → `fitness.workout`.** A wearable summary and a structured
  session with steps are the same performed event. `metrics` and `steps` are both
  optional fields on `fitness.workout` (at least one, or an interval + sport, is
  present).
- **`trainingPlan` + reusable class template → `fitness.routine`.** One session
  blueprint handles both an instructor-authored indoor cycling class (no `subject`,
  no `scheduled`) and a coach-assigned session for one athlete (optional `subject`
  and `scheduled`).
- **`aggregate` + `dailySummary` + `intakeAggregate` → `core.summary`.** One rollup
  entity carries a `scope` (`day`, `meal`, `interval`), `metrics` or `nutrients`,
  `completeness`, and optional statistical metadata (`statistic`, `weighting`,
  `sampleCount`, `coverage`).
- **`labReportBundle` is removed as a kind.** A closed bundle of a report with its
  specimens and results is a FitData document with `references: "closed"`, not a
  separate entity kind.

## Canonical `kind` catalog

| New `kind` | Replaces | Lifecycle | Meaning |
| --- | --- | --- | --- |
| `core.measurement` | `observation` | `revision` | Point-in-time reading (body mass, resting HR, HRV, temperature, soreness) |
| `core.series` | `series` | `revision` | Sampled time-series stream (HR, power, cadence, speed, GPS) |
| `core.summary` | `aggregate`, `dailySummary`, `intakeAggregate` | `revision` | Rolled-up totals or statistics for a day, meal, or interval |
| `core.tombstone` | `tombstone` | `revision` | Deletion marker for an exact `{ id, revision }` |
| `health.sleep` | `sleep` | `revision` | Sleep interval, nap flag, stages, and sleep metrics |
| `health.biomarker` | `biomarkerConcept` | `version` | Analyte or biomarker concept |
| `health.lab_test` | `testDefinition` | `version` | Measurable lab assay (biomarker, specimen, property, scale, method, units, mappings) |
| `health.specimen` | `specimen` | `revision` | Biological sample metadata and collection time |
| `health.lab_result` | `labResult`, `labObservation` | `revision` | Single laboratory test result with raw text, typed value, status, review, and ranges |
| `health.lab_report` | `labReport` | `revision` | Laboratory report grouping panels, specimens, and results |
| `fitness.routine` | `trainingPlan`, proposed `classDefinition` | `version` | Reusable or scheduled session blueprint (steps or timed segments, targets, cues) |
| `fitness.workout` | `workout`, `activity` | `revision` | Performed exercise session (sport, interval, status, summary metrics, optional steps) |
| `fitness.threshold` | `threshold` | `revision` | Reference performance value (FTP, max HR, 1RM) |
| `nutrition.food` | `food`, `foodDefinition` | `version` | Food item, servings, and nutrient compositions |
| `nutrition.nutrient` | `nutrientDefinition` | `version` | Nutrient concept, preferred unit, and external codes |
| `nutrition.intake` | `nutritionEntry`, `intakeEntry` | `revision` | Logged consumption of a food snapshot or direct nutrients |
| `nutrition.meal` | `meal` | `revision` | Named group of `nutrition.intake` references |
| `nutrition.goal` | `nutritionGoal` | `revision` | Target nutrient amounts over a period |

Planned future kinds follow the same convention, for example `fitness.exercise`
(versioned exercise catalogue item) and `fitness.program` (multi-session schedule
referencing `fitness.routine` versions).

## Fitness model: `fitness.routine` and `fitness.workout`

### Two execution layouts in `fitness.routine`

Strength sessions and timed classes work differently:

- **Step-based routines** (strength, mobility, circuits) are ordered sequences where
  duration depends on execution pace.
- **Timeline-based routines** (indoor cycling classes, erg workouts, timed audio
  classes) run on an elapsed clock with target curves and independent cues.

`fitness.routine` supports both cleanly through its `structure` field:

- `structure.kind: "steps"` — ordered `steps` with `exercise`, `targets`, optional
  `load`, `restSeconds`, `side`, and `role`.
- `structure.kind: "timeline"` — `durationSeconds`, ordered `segments`
  (`startSeconds`, `endSeconds`, `targets`, optional `label`, `role`), and optional
  `cues` (`atSeconds`, optional `posture`, `resistance`, `text`).

Presentation concerns such as audio tracks, player themes, visual presets, and video
export settings remain outside FitData (owned by the consuming app or placed under
namespaced `extensions`).

### Relative targets without mandatory rider IDs

In the previous training draft, a `relative` target required a pinned reference to one
person's `threshold` record. That prevented sharing routines across riders.

In this model, relative targets (both steady `relative` and sloped `ramp`) support:

- **`basis`** (namespaced code such as `fitdata:ftp`, `fitdata:max_hr`,
  `fitdata:one_rep_max`) — resolves against whichever rider's applicable
  `fitness.threshold` is active when they follow the routine.
- **Optional `threshold`** (`{ id, revision }`) — pins one specific person's threshold
  when a routine is personalized or archived for auditability.

### Example: indoor cycling `fitness.routine`

No `subject`, no `provenance`, and no `classDefinition` wrapper are required:

```json
{
  "kind": "fitness.routine",
  "id": "example:five-minute-climb",
  "version": "1",
  "sport": "fitdata:indoor_cycling",
  "name": "Five-minute climb",
  "structure": {
    "kind": "timeline",
    "durationSeconds": 300,
    "segments": [
      {
        "id": "climb",
        "startSeconds": 0,
        "endSeconds": 300,
        "targets": [
          {
            "metric": "fitdata:power",
            "target": {
              "kind": "ramp",
              "basis": "fitdata:ftp",
              "unit": "%",
              "start": 70,
              "end": 85,
              "interpolation": "linear"
            }
          },
          {
            "metric": "fitdata:cadence",
            "target": {
              "kind": "range",
              "unit": "/min",
              "min": 75,
              "max": 85
            }
          }
        ]
      }
    ],
    "cues": [
      { "atSeconds": 0, "posture": "seated", "text": "Start seated." },
      { "atSeconds": 180, "posture": "standing", "text": "Stand for the final two minutes." }
    ]
  }
}
```

### Example: performed `fitness.workout` linked to the routine

```json
{
  "kind": "fitness.workout",
  "id": "example:ride-2026-11-29",
  "revision": 1,
  "sport": "fitdata:indoor_cycling",
  "interval": {
    "start": "2026-11-29T07:30:00+01:00",
    "durationSeconds": 300
  },
  "status": "completed",
  "routine": { "id": "example:five-minute-climb", "version": "1" },
  "metrics": [
    { "metric": "fitdata:power_mean", "value": 162, "unit": "W" },
    { "metric": "fitdata:heart_rate_mean", "value": 154, "unit": "/min" }
  ],
  "sessionRpe": 7
}
```

If a multi-user platform stores this workout, it attaches `subject` and `provenance`
(or sets a document-level `subject` and validates against a `multi_subject` profile).

## Document envelope and profiles

```json
{
  "format": "fitdata",
  "version": "0.1.0-beta.1",
  "profiles": ["fitdata:core", "fitdata:fitness"],
  "subject": "example:athlete",
  "producer": { "name": "example-app", "version": "0.1.0-beta.1" },
  "references": "closed",
  "records": []
}
```

- `subject` on the document is optional. When present, it serves as the default subject
  for revisioned records that omit `subject`.
- `producer` on the document is optional (`{ name, version }`). It identifies the
  software that serialized the document (not the sensor or source that recorded each
  individual record, which lives in `provenance`). Exporters and mappers populate it
  by default; strict or audit profiles may require it.
- `profiles` declares which domain schemas and policy rules apply.
- Validation stays layered:
  1. **Entity validation** checks standalone structure and local semantics without
     requiring a `subject`.
  2. **Document validation** resolves references, revisions, tombstones, and profile
     requirements (such as `fitdata:profile.multi_subject` requiring `subject` on every
     personal record).

## Rollout sequence

Before public launch, migrate cleanly in one coordinated pass
per package rather than carrying legacy aliases:

1. **`@fitdata/core`** — Make `subject`, `recordedAt`, and `provenance` optional in the
   shared envelope; add versioned-entity base fields and profile validation hooks; define
   `core.measurement`, `core.series`, `core.summary`, and `core.tombstone`.
2. **`@fitdata/health`** (replaces `@fitdata/biomarkers`) — Own sleep, status
   periods, check-ins, and lab records as `health.sleep`, `health.status`,
   `health.checkin`, `health.biomarker`, `health.lab_test`, `health.specimen`,
   `health.lab_result`, and `health.lab_report`; replace `labReportBundle` with a
   closed document helper; make `subject` optional on event records.
3. **`@fitdata/fitness`** — Replace `trainingPlan` / `workout` / `threshold` with
   `fitness.routine`, `fitness.workout` (absorbing `activity`), and `fitness.threshold`;
   add timeline structure (`segments`, `cues`, `ramp`, basis-relative targets).
4. **`@fitdata/nutrition`** — Rename kinds to `nutrition.food`, `nutrition.nutrient`,
   `nutrition.intake`, `nutrition.meal`, and `nutrition.goal`; replace `intakeAggregate`
   with `core.summary`; make `subject` optional on event records.
5. **`@fitdata/sdk` (SDK)** — Compose all four domain packages into the unified document
   schema, make document `producer` optional, update mappers, regenerate all JSON
   Schemas, and update examples and tests.

## Decisions resolved

1. **Health domain:** One `@fitdata/health` package owns sleep, status periods,
   check-ins, and laboratory records, so package names and `kind` domains match 1:1
   (`core`, `health`, `fitness`, `nutrition`). `@fitdata/core` keeps only
   domain-neutral records. Vitals and body metrics use `core.measurement`,
   `core.series`, and `core.summary`.
2. **Lab registry isolation:** The LOINC-mapped lab registry is exported from
   `@fitdata/health/lab-registry`, not the package root, so sleep- or check-in-only
   consumers never load it.
3. **Document `producer`:** Make `producer` optional on the base document schema;
   exporters still set it by default, and audit profiles can require it.
