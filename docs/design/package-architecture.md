# Package ownership and versioning

Decision date: 2026-11-01. Fitness is now a domain package. Keep domain
specifications and their implementations together in the existing Turborepo
monorepo. FitData remains one specification family. Domains can have independent
versions after publication. A package boundary does not create a separate product
or a separate repo.

## Implemented dependency direction

```mermaid
flowchart TD
  SDK[@fitdata/sdk: document and import orchestration] --> Core[@fitdata/core]
  SDK --> Health[@fitdata/health]
  SDK --> Fitness[@fitdata/fitness]
  SDK --> Nutrition[@fitdata/nutrition]
  Health --> Core
  Fitness --> Core
  Nutrition --> Core
```

Arrows mean “depends on.” Core must not import a domain. Domains must not import
the SDK or an application. The `fitdata` document composes the health, fitness,
and nutrition records.

| Owner | Current responsibilities |
| --- | --- |
| Core | Shared IDs, quantities, unit conversion, time, codes, source/provenance, live-record envelope, validation results, JSON preflight, shared measurement rules and checking tools |
| Health | Sleep, status periods, check-ins, biomarkers, lab tests, specimens, lab results, lab reports, reference ranges, LOINC-mapped lab registry |
| Fitness | Routines, workouts, programs, assignments, athlete profiles, embedded exercise references, sets/steps, blocks, timelines, targets, loads, thresholds, repetition rules, local semantics, fitness reference semantics |
| Nutrition | Food/nutrient definitions, food intake snapshots, serving calculations, meals and relationship checks, goals, intake aggregates |
| SDK | Document format, record union, JSON/JSONL, history, reference resolution, source mappers, calculations |

Core's measurement rules cover quantities used across domains, such as duration,
distance, power, heart rate, and body mass. They are a small draft vocabulary,
not a full unit catalogue. Fitness owns repetition rules. The SDK composes these
rules across domains. Do not move provider
fields, food definitions, or fitness policy into core merely to avoid an import.

The generic `activity` record remains in the SDK. It represents a source activity
summary, which can link to a structured workout. Ownership of activity summaries
and sampled observations needs a separate domain review.

## Layout within each domain

Use this layout as components become real. Do not create empty placeholder APIs.

```text
packages/fitness/
  SPEC.md                  human-readable draft contract
  README.md                package use and limits
  package.json             version, dependencies, explicit exports
  src/schema.ts            executable structural schemas and derived types
  src/validate.ts          domain semantic and relationship rules
  src/registry.ts          domain vocabulary and rule composition
  src/mappers/<source>.ts  future source-to-fitness adapters
  src/calculations/        future pure fitness calculations
  schemas/                 generated JSON Schema
  tests/                   original conformance and source mapping cases
```

Fitness already includes the specification, schemas, types, validation, registry,
and tests. Mapper and calculation directories are proposed. Existing nutrition
and biomarker documentation can move beside their packages as those contracts
settle. Shared research and architecture decisions stay under repository `docs/`.

Generate types and JSON Schema from one structural schema. Keep semantic rules in
the same domain. JSON Schema cannot express every reference or numerical rule.
Keep prose, examples, structural schema, semantics, and tests consistent in each
change. Do not maintain parallel hand-written DTOs in consuming applications.

## Mapper ownership

External provider mappers normalize other formats into FitData. Own each mapper
in the package that owns its output contract. Proposed public paths:

| Proposed import | Output owner |
| --- | --- |
| `@fitdata/health/mappers/<source>` | Health records from a reviewed source format |
| `@fitdata/fitness/mappers/hevy` | Fitness records from a documented Hevy export dialect |
| `@fitdata/nutrition/mappers/openfoodfacts` | Food/nutrient records from a pinned product API dialect |

These paths are proposals, not available imports. Domain mapper subpaths ship in
the same package and release as the schema they produce. They should accept
`unknown`, validate the source at entry, and return canonical records plus explicit
issues and mapping dispositions. Preserve source evidence and unresolved meaning.
Mapper context supplies subject identity, revision allocation, and import time;
the mapper does not depend on a product database or authenticate to a provider.

Expose mappers through explicit subpaths. Importing a domain's basic types or
validator should not load every provider parser. Keep source types private unless
they are an intentional, documented API.

A provider can span domains. For example, one wearable export can contain activity,
sleep, body measurements, and workouts. Its import coordinator should parse the
input once and call the relevant domain adapters. Do not make fitness depend on
nutrition or place all provider code into fitness. The SDK can own that
cross-domain coordinator and document assembly.

Extract shared CSV, XML, FIT, or archive parsing into format packages only when
there is a real reuse or dependency need. Those packages decode formats; domains
assign canonical meaning. Keep large parsers optional. Framework components,
storage adapters, and provider authentication also belong outside the domain spec.

### Direct adoption by our products

CLIPIN and Convex Wearables should use the mature FitData schemas, types,
validators, and libraries in their domain models. The products can retain
application-specific fields and storage details. Shared domain meaning belongs
to FitData. Our products can also consume FitData's external provider mappers.

Existing CLIPIN models are evidence for specification gaps. They are not the
contracts that FitData must accommodate permanently. A future migration can
convert historical data and then retire the old domain models. Any conversion
needed for that migration belongs in the consumer repository.

All seven existing entry points remain at `@fitdata/sdk/mappers` for now. The CLIPIN
workout and nutrition mappers are prototypes for the old CLI data. They are not
planned public domain adapters. The earlier proposal to expose
`@fitdata/fitness/mappers/clipin` is withdrawn. Review these prototypes for removal
from FitData before publication. Do not expand them into a permanent integration.

Product adoption and data migration wait until the specification is mature.
Current work develops the specification, libraries, conformance tests, and
external provider support. External mapper extraction should still separate
source conversion from SDK document assembly. New nutrition adapters should
start in nutrition and should not inherit the legacy SDK document dependency.

## Calculations and registries

Keep a domain calculation beside its contract. Expose it through an optional
`/calculations` subpath when implemented. Its inputs, output units, algorithm ID,
algorithm version, rounding, evidence, and applicability limits form part of its
API. Shared decimal or unit operations can live in core. Cross-domain calculations
can live in a separate package once a concrete use requires them.

Shared unit conversion now lives in core. The SDK re-exports the same function.
Nutrition exposes `createFoodIntake` at its root and through `/calculations`.
Its specification is packaged in `packages/nutrition/SPEC.md`.

Use domain `/registry` exports for definition data and lookup APIs. A registry
version identifies the dataset. Each versioned exercise, nutrient, or analyte
definition also retains its own identity/version. Do not require a schema change
for every new definition. Do not bundle a food database into the first release.

## Version and compatibility rules

| Version | Identifies | Change example |
| --- | --- | --- |
| Package | Public executable API, exports, included adapters and data | Add a mapper or fix its output |
| Domain schema | Serialized structure and normative meaning | Change the meaning of load or a required field |
| Document profile | Supported composition of domain schema versions | Accept a new nutrition schema in a document |
| Definition/registry | A concept definition or a dataset of definitions | Correct an exercise identity mapping |
| Record revision | A person's corrected record | Correct repetitions for a performed set |
| Mapper/algorithm | Transformation behavior recorded in provenance | Change a unit interpretation or a formula |

All five publishable packages (`@fitdata/core`, `@fitdata/health`,
`@fitdata/fitness`, `@fitdata/nutrition`, `@fitdata/sdk`) align in lockstep via
`npm run check:release` during `0.x`. Record revisions, canonical definition
versions (`"1"`), and external source versions remain independent data provenance.

Once published to npm, artifacts remain immutable under their published version.
See [GOVERNANCE.md](../../GOVERNANCE.md) and [SPEC.md](../../SPEC.md) for wire
version compatibility (`SUPPORTED_FORMAT_VERSIONS`) and release rules.

## Verification gates

- Domain conformance cases test structure and meaning, including invalid inputs.
- SDK integration cases test graph checks and composed record behavior.
- An independent JSON Schema validator tests generated structures.
- Browser bundling checks the runtime dependency boundary.
- Temporary tarball consumers check declared exports, runtime imports, and types.

Application integration tests remain separate. CLIPIN and Convex Wearables should
consume public package exports. They should not import source files across repos
or become dependencies of a FitData domain.
