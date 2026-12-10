# FitData Fitness (`@fitdata/fitness`)

Draft fitness specification and TypeScript implementation (`fitness.*`).
This package owns `fitness.routine` (step-based, block-based, and timeline-based
blueprints), `fitness.workout` (structured and wearable performed sessions),
`fitness.threshold`, `fitness.program`, `fitness.assignment`, and
`fitness.profile`. It depends only on `@fitdata/core` and Zod.

Package and schema version: `0.1.0-beta.2` (`Apache-2.0`).

```ts
import { validateFitnessRecord, type Workout } from "@fitdata/fitness";

const result = validateFitnessRecord(input);
if (result.ok && result.value.kind === "fitness.workout") {
  const workout: Workout = result.value;
  // Use the parsed workout. Inspect result.issues for warnings.
}
```

`validateFitnessRecord` checks structure, quantities, loads, targets (including
ramps and basis-relative targets), segment windows, cue uniqueness (`duplicate_cue`),
local step IDs, and scheduled timezones. Standalone routine structure schemas
(`stepsStructureSchema`, `blocksStructureSchema`, non-recursive
`timelineStructureSchema`), pure timeline/target evaluation helpers
(`getActiveSegmentAt`, `getActiveCuesAt`, `interpolateRampTarget`,
`evaluateSegmentTargetAt`, `resolveZoneForValue`, `resolveTargetWithThreshold`),
and canonical code constants (`FITNESS_SPORTS`, `FITNESS_TARGET_BASES`,
`FITNESS_METRICS`, `FITNESS_LEVELS`) are exported from the package root.
`validateFitnessRecord` returns a `references_unchecked` warning when a record
contains external references. Use `validateDocument` from `@fitdata/sdk` (or
`@fitdata/sdk/core`) for full document graph validation.

Structural JSON Schema is exported at `@fitdata/fitness/schema.json`. Read the
[specification](SPEC.md), [fitness example](../../examples/fitness.json), and
[entity model RFC](../../docs/design/entity-model-and-naming.md).
