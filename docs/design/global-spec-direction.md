# Global specification direction

Decision date: 2026-11-01. This decision supersedes earlier statements that
made third-party draft compatibility or legacy CLIPIN models authoritative.

## Purpose

FitData is an independent global specification for health observations,
wearables, fitness, food, and nutrition. Its model must support different products,
countries, languages, data sources, and implementation languages. A TypeScript
library is the first implementation, not the definition of the audience.

CLIPIN and Convex Wearables are intended primary consumers and sources of real requirements.
Their existing schemas contain product-specific and historical choices. Those
choices must be assessed, not transferred into the standard by default. Consumers
will adapt to the mature specification. The specification will not require their
database IDs, account system, backend, workflows, or storage layout.

Our products will adopt FitData's canonical schemas, types, validation, and shared
libraries once the specification is mature. They should use those contracts in
their domain models. Application-specific fields can remain in the application.
Permanent converters from separate CLIPIN domain models are not the target design.

External provider mappers normalize formats that do not use FitData. Our products
can reuse those mappers when they import external data. Temporary conversion of
existing CLIPIN data belongs to a future migration in the CLIPIN repository.

Provider mappers are pure functions from one provider's API payload to FitData
records, added one provider at a time with versioned payload schemas and
synthetic fixtures. They hold the source normalization that Convex Wearables
currently implements. HTTP, credentials, sync, retries, webhooks, and deletion
jobs stay in the integration that calls them. A mapper records what the source
means; it does not copy a host's storage choices. Where an existing integration
approximates (for example, a lowest sleep heart rate stored as resting heart
rate), the mapper keeps the source meaning and the integration's adapter can
derive its own value.
The current CLIPIN mapper is a prototype. It does not justify a public training
adapter or make CLIPIN's current schemas authoritative. No product adoption or
data migration is part of the current specification work.

FitData is designed as an independent specification. It does not require wire
compatibility with peer draft formats. Any future adapter must earn its priority
through a concrete use case. Breadth and correctness are measured against domain
requirements and independent examples.

## Accepted feedback

- Use a Turborepo monorepo.
- Keep shared foundations small. Let domain contracts evolve independently.
- Make our products direct consumers after the specification matures. Keep legacy
  application migration code with those products. This supersedes the earlier
  proposal for `@fitdata/fitness/mappers/clipin`.
- Develop biomarkers, fitness, and nutrition alongside wearable observations.
- Use schema and adapters first for food data. The user confirmed this choice on
  2026-11-01. A bundled canonical food catalogue is not the first release objective.
- Maintain small, versioned definition registries where they establish meaning:
  nutrients, units, exercise identities, analyte concepts, and reviewed code mappings.
  A registry of definitions is different from a database of commercial food records.
- Continue with reviewable examples and feedback rounds before declaring stability.

## Package boundaries now

| Package | Role | Current status |
| --- | --- | --- |
| `@fitdata/core` | Shared identifiers, quantities, time, source/provenance, live-record envelope, measurement rules, validation tools | Extracted from the existing draft; used by all other packages |
| `@fitdata/health` | Sleep, status periods, check-ins, biomarkers, lab tests, specimens, results, reports, reference ranges, LOINC-mapped lab registry | Standalone records with validators, JSON Schema, examples, tests; composed by the `fitdata` document |
| `@fitdata/fitness` | Workouts, plans, exercise references, sets/steps, targets, loads, thresholds | Extracted with standalone validation and schema; composed by M1 |
| `@fitdata/nutrition` | Food and nutrient definitions, compositions, servings, historical intake snapshots, meals, aggregates | Experimental standalone records with calculations, record/relationship validators, JSON Schema, examples, tests |
| `@fitdata/sdk` in `packages/sdk` | Unified document composition, source mappers, JSON/JSONL, streaming validation, calculations | Composes core, health, fitness, and nutrition |

Fitness owns its domain contract. Keep domain mappers, registries, and
calculations in that domain package through explicit subpath exports. Extract
observations, format parsers, or cross-domain integrations into additional packages
when they own a real contract and tests. See the
[package architecture](package-architecture.md) for ownership and migration rules.
Do not create one package per record or empty placeholder packages.

## Version policy

Keep these versions distinct:

1. Package version identifies executable code and public APIs.
2. Schema version identifies the serialized domain contract.
3. Definition version identifies a particular food, nutrient, analyte, or exercise
   definition. Editing that definition does not require a schema change.
4. Record revision identifies a correction to a person's recorded event or result.
5. Mapper and calculation versions identify transformation behavior.

All five publishable packages align under `npm run check:release` during `0.x`.
Canonical definition versions (`health.biomarker`, `nutrition.nutrient`) evolve
independently from package releases. See [GOVERNANCE.md](../../GOVERNANCE.md)
and [SPEC.md](../../SPEC.md).

Turborepo schedules builds and tests through package dependencies. It does not define
schema compatibility or release policy. The implementation uses npm workspaces and
local caching. See the official [repository structure](https://turborepo.dev/docs/crafting-your-repository/structuring-a-repository)
and [task configuration](https://turborepo.dev/docs/crafting-your-repository/configuring-tasks) documentation.

Before composing independently versioned domain records into one document, define
a document profile manifest and a supported-version matrix. The likely design is
one envelope that declares exact domain schema versions. Unknown required profiles
must not be silently accepted. That document design is still open for review.

## Evidence and acceptance

Every domain needs examples from at least two independent source families and one
source-neutral example. Use local products to expose missing requirements and to
test adoption. Retain source-specific information when a source cannot establish
canonical meaning. Missing information must remain missing.

Import claims must name an input dialect, version, direction, and verified fields.
An adapter based on source documentation is not a tested importer for an arbitrary
export file. Existing M1 mapper support remains unchanged in this round.

See the domain specifications (`packages/core/SPEC.md`, `packages/health/SPEC.md`,
`packages/fitness/SPEC.md`, `packages/nutrition/SPEC.md`) for implemented contracts.

## Next feedback rounds

1. Review food identity, composition bases, nutrient meaning, and portion references.
   Use Open Food Facts, USDA, Eat This Much, and neutral examples.
2. Review intake items versus meal/day aggregates, recipe versions, photo estimates,
   and user corrections. Use MyFitnessPal, MacroFactor, Cal AI, and CLIPIN evidence.
3. Review analyte identity, specimens, original results, normalization, report
   revisions, and contextual reference ranges. Use LOINC, UCUM, and FHIR as prior art.
4. Review domain composition and version negotiation, then migrate the M1 document
   deliberately. Pilot consumers only after the selected contracts have evidence.
