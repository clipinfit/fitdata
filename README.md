# <picture><source media="(prefers-color-scheme: dark)" srcset="brand/fitdata-mark-dark.svg"><img src="brand/fitdata-mark-light.svg" width="36" height="36" alt=""></picture> FitData

FitData is an open beta specification (`0.1.0-beta.2`, Apache-2.0) and library
for portable health, fitness, and nutrition data. It provides typed records,
validation, JSON/JSONL import and export, and offline source mappers. The
implementation is a Turborepo workspace with domain-owned TypeScript packages
and the `fitdata.dev` documentation site.

The current draft covers observations, sampled series, aggregates, sleep, health
status periods, check-ins, lab results, activities, daily summaries, planned and
performed workouts, thresholds, food, nutrition entries and goals, and record
deletion history.

The [global specification direction](docs/design/global-spec-direction.md) is the
current design authority. Our products, including CLIPIN, will adopt the mature
schemas and libraries directly. Provider mappers normalize external formats.
Legacy application migration code belongs in the consumer repository. Food data
follows a schema-and-adapters-first approach rather than a bundled
commercial-food catalogue.

| Package | Current scope |
| --- | --- |
| `@fitdata/core` | Shared values, IDs, time, provenance, units and conversions, optional-ownership envelopes, `core.measurement`, `core.series`, `core.summary`, `core.tombstone` |
| `@fitdata/health` | `health.sleep`, `health.status`, `health.checkin`, `health.biomarker`, `health.lab_test`, `health.specimen`, `health.lab_result`, `health.lab_report`, and the 55-biomarker / 87-test LOINC registry |
| `@fitdata/fitness` | `fitness.routine` (steps and timed class timelines with ramps/cues), `fitness.workout`, `fitness.threshold`, `fitness.program`, `fitness.assignment`, `fitness.profile` |
| `@fitdata/nutrition` | `nutrition.food`, `nutrition.nutrient`, `nutrition.intake`, `nutrition.meal`, `nutrition.goal`, `nutrition.recipe`, `nutrition.profile`, and serving calculations |
| `@fitdata/sdk` | Unified document composition of all four domains, profiles, JSON/JSONL & streaming I/O, history, offline provider mappers |

All four domain packages compose directly into the `@fitdata/sdk` document schema using
uniform `domain.noun` kinds and optional ownership metadata. See the
[top-level specification](SPEC.md),
[entity model and kind naming RFC](docs/design/entity-model-and-naming.md),
[health specification](packages/health/SPEC.md),
[fitness specification](packages/fitness/SPEC.md),
[nutrition specification](packages/nutrition/SPEC.md), and
[package architecture](docs/design/package-architecture.md).

The [complete laboratory report](examples/domains/health/complete-report.md)
shows blood and urine panels, source ranges, and missing values inside a closed
FitData document.

Current public beta release: `0.1.0-beta.2` (Apache-2.0). Run `npm run check:release`
to verify package, schema, and registry alignment. See
[LICENSE](LICENSE) and [NOTICE](NOTICE).

## Work locally

Use Node.js 22 or later. The nutrition intake pass was tested with Node.js 24.22.1.

```sh
npm ci
npm run check
```

`check` runs lint, type checks, schema drift checks, unit and integration tests,
the build, a browser bundle check, and a temporary package installation test.
Run `npm run schema` after changing structural schemas.

`npm run dev:web` serves the documentation site and validator locally. Run
`npm run build:web` to verify the production Next.js build.

After `npm run build`, code inside this package can use its package exports:

```ts
import { serializeJsonLines } from "@fitdata/sdk";
import { mapStravaActivities } from "@fitdata/sdk/mappers";

const result = mapStravaActivities([], {
  subject: "example:athlete",
  importedAt: "2026-11-01T10:00:00Z",
  revision: 1,
  mode: "strict",
});
if (result.status !== "rejected") {
  console.log(serializeJsonLines(result.document));
}
```

For non-empty inputs, use the original synthetic [source fixtures](packages/sdk/tests/fixtures)
and [FitData examples](examples). Mappers accept caller-supplied data. They do not
connect to accounts or call provider APIs.

## Current contracts

- [Top-level specification](SPEC.md): design principles, document envelope, profiles, streaming, and versioning policy.
- [Core specification](packages/core/SPEC.md): primitives, units, time variants, series chunking, rollups, and tombstones.
- [Health specification](packages/health/SPEC.md): sleep, status, check-ins, and LOINC lab reports.
- [Fitness specification](packages/fitness/SPEC.md): routines, timelines, workouts, programs, assignments, and thresholds.
- [Nutrition specification](packages/nutrition/SPEC.md): foods, canonical nutrients, intakes, meals, recipes, and goals.
- [Conformance suite](conformance/README.md), [Contributing](CONTRIBUTING.md), [Code of Conduct](CODE_OF_CONDUCT.md), [Governance](GOVERNANCE.md), [Changelog](CHANGELOG.md), and [Security](SECURITY.md).

Offline mappers in `@fitdata/sdk/mappers` normalize Strava API activities/streams,
Garmin activities/dailies, Oura API v2, Ultrahuman Partnership API, Google
Health API v4, Withings API, decoded FIT messages, Convex Wearables (events,
points, rollups, menstrual cycles), Apple HealthKit, Android Health Connect,
Hevy CSV, Strong CSV, GPX, and Open Food Facts v3.6. Binary FIT decoding,
Strava CSV export parsing, and live OAuth account sync remain out of scope for
the pure offline mapper layer.

## Licensing and project links

FitData specifications, schemas, conformance vectors, and packages are licensed under the
[Apache-2.0 license](LICENSE). Required third-party notices live in [NOTICE](NOTICE)
and `packages/health/LOINC_short_license.txt`.

Website and documentation live at [fitdata.dev](https://fitdata.dev) (`apps/web`).
Brand marks, lockups, and icon assets live in [brand/README.md](brand/README.md).
Source repository: `github.com/clipinfit/fitdata`.

