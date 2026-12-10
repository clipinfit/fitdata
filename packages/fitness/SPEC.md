# FitData fitness specification

Status: implemented draft. Schema version: `0.1.0-beta.2`.

This specification defines fitness records independently of an application or
database. It covers planned and performed workouts, nested blocks/circuits/ladders,
timed classes, wearable activities with laps and zones, multi-session programs,
coach assignments, athlete profiles, and personal thresholds. Raw vitals, daily
steps, and body composition stay in `@fitdata/core` (`core.measurement`,
`core.series`, `core.summary`), while sleep, physiological status periods,
check-ins, and lab records stay in `@fitdata/health`.

The [schemas](src/schema.ts) define structure. The [semantic checks](src/validate.ts)
define rules that JSON Schema cannot express. The generated
[JSON Schema](schemas/fitness.schema.json) is a structural projection of those
schemas.

## Record kinds

| Kind                 | Lifecycle  | Purpose                                                                                                                                                                                                                                                    |
| -------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fitness.routine`    | `version`  | Reusable or scheduled session blueprint (`steps`, recursive `blocks`, or elapsed-clock `timeline`), optional `zones`, `level`, `intent`, `qualities`, `disciplines`                                                                                        |
| `fitness.workout`    | `revision` | Performed exercise session (`in_progress`, `completed`, `partial`, `aborted`) with summary `metrics`, performed `steps`, wearable `segments` (`lap`, `split`, `length`, `set`), time-in-`zones`, `pauseIntervals`, `outcome`, `participants`, and `effort` |
| `fitness.threshold`  | `revision` | Reference performance value (FTP, max HR, 1RM) with `tested` or `estimated` provenance                                                                                                                                                                     |
| `fitness.program`    | `version`  | Multi-session training plan with `phases`, ordered `routines` (or mutually exclusive `recurrence`), and declarative `progression`                                                                                                                          |
| `fitness.assignment` | `revision` | Athlete-scoped binding to a `fitness.routine` version with `eligibleDate`, `status`, coaching rationale, optional `overrideStructure`, and linked `workout`                                                                                                |
| `fitness.profile`    | `revision` | Portable athlete training context: `primaryGoal`, `experienceLevel`, `setups` (environment, access preset, available equipment), preferred/excluded exercises, and limitations                                                                             |

## Routine structures

Each structure variant is exported both as a standalone schema
(`stepsStructureSchema`, `blocksStructureSchema`, non-recursive
`timelineStructureSchema`) and as the `routineStructureSchema` union:

1. **`steps`** — Flat ordered planned steps (`1–1,000`).
2. **`blocks`** — Recursive blocks (bounded to depth `6`) supporting `phase`
   (`warmup`, `main`, `cooldown`), `grouping` (`superset`, `circuit`, `drop_set`,
   `rest_pause`, `cluster`, `complex`), `repetitions` or mutually exclusive
   `roundScheme` (e.g. `[21, 15, 9]`), and `scoring` (`for_time`, `amrap`,
   `emom`, `tabata`, `send_off`, `rounds`).
3. **`timeline`** — Fixed-duration class or erg blueprint (`durationSeconds`,
   ordered non-overlapping `segments` with optional block/interval/countdown
   markers, and point or durational segment-linked `cues` with optional unique
   `id`, `atSeconds`, `endSeconds`, `segmentId`, `title`, `posture`, `resistance`,
   and up to 2,000-character `text`).

Pure timeline evaluation helpers (`getActiveSegmentAt`, `getActiveCuesAt`,
`interpolateRampTarget`, `evaluateSegmentTargetAt`, `resolveZoneForValue`,
`resolveTargetWithThreshold`) and canonical code constants (`FITNESS_SPORTS`,
`FITNESS_TARGET_BASES`, `FITNESS_METRICS`, `FITNESS_LEVELS`) ship alongside the
schemas. Routine and program `description` fields allow up to 2,000 characters.

## Targets, exercise identity, and loads

- **Targets**: `exact`, `range`, `relative`, `relative_range`, `ramp` (`linear`
  or `step`, absolute or basis/threshold relative), `zone`, and `stop_condition`.
- **Exercise references**: Require a canonical `id` or an `opaque` fallback,
  plus optional `version`, `name`, structured `facets` (`movementPattern`,
  `equipment`, `anatomy`, `modality`, `laterality`, `rangeOfMotion`, `grip`,
  `stance`, `barPosition`), and external `coded` references. No exercise library
  dataset is bundled.
- **Load basis**: `external_total`, `external_per_hand`, `added`, `assisted`, or
  `bodyweight_fraction`.
