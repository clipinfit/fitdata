# FitData Governance

FitData is an open, vendor-neutral specification and TypeScript toolkit for
portable health, fitness, and nutrition data.

## Stewardship

- During the `0.x` specification cycle, FitData is stewarded by **CLIPIN FIT**.
- The specification is vendor-neutral: no product's internal database layout
  defines the wire contract, and consumer-specific migration logic stays outside
  FitData.

## Change classes

1. **Editorial and non-normative changes** (typos, examples, documentation
   clarity, internal refactors): reviewed and merged through standard pull
   requests.
2. **Registry and vocabulary additions** (new canonical biomarkers, LOINC lab
   tests, canonical nutrients, reviewed UCUM units): require primary-source
   evidence and conformance tests. Canonical definition versions (`version: "1"`,
   etc.) evolve independently of package release versions.
3. **Normative schema and semantic changes** (record kinds, required fields,
   profile rules, validator invariants): proposed via an issue or RFC with
   rationale, concrete examples, and conformance vectors before merge.
4. **Extension promotion:** applications can ship custom data today under
   namespaced `extensions` keys and custom `requiredProfiles` handlers.
   Widely adopted extensions may be proposed for promotion into a core domain
   specification as backward-compatible additions.

## Versioning and immutability

- FitData follows [Semantic Versioning 2.0.0](https://semver.org/).
- All five packages (`@fitdata/core`, `@fitdata/health`, `@fitdata/fitness`,
  `@fitdata/nutrition`, `@fitdata/sdk`) publish in lockstep during `0.x`.
- Once a version is published to npm or tagged as a release, that version is
  immutable.
- Every generated JSON Schema carries an immutable `$id` URI
  (`https://fitdata.dev/schemas/<version>/<name>.schema.json`).
- Wire format acceptance is governed explicitly by `SUPPORTED_FORMAT_VERSIONS`.

## Licensing

FitData specifications, schemas, conformance vectors, and reference packages are
licensed under the [Apache-2.0 license](LICENSE). Third-party notices live in
[NOTICE](NOTICE) and `packages/health/LOINC_short_license.txt`.
