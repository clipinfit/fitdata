# Releases and versioning

FitData publishes public beta prereleases (`0.1.0-beta.2`) under the Apache-2.0
license. Keep all FitData-owned package, schema, registry, mapper, and producer
versions aligned via `npm run check:release`. Keep root workspace and `apps/web`
private; the five publishable packages under `packages/` declare
`"publishConfig": { "access": "public" }`.

Do not change external dependency versions or external source versions merely to
match the FitData release version. Record revisions and definition references
describe data; they are not project release numbers.

Once a beta or stable version is published to npm, treat that version as
immutable and increment SemVer (the next `-beta.N`, then stable releases) for
subsequent publications.

release-please manages version bumps. Do not bump versions by hand. On each
push to `main`, the Release Please workflow opens or updates a release PR from
Conventional Commit messages. It bumps the root `package.json`, and then
`npm run version:sync` aligns every other FitData version label, appends the
previous wire version to `SUPPORTED_FORMAT_VERSIONS`, promotes the CHANGELOG
`[Unreleased]` section, and regenerates the JSON Schemas. Merging the release PR
creates the `vX.Y.Z` tag and the GitHub prerelease. Publish to npm by hand after
the merge. Write curated entries in the CHANGELOG `[Unreleased]` section in each
PR; `tools/sync-version.mjs` skips CHANGELOG history when it replaces versions.

# Keep everything current

Every change updates all affected surfaces in the same pass: package READMEs and
SPEC files, root `README.md` and `SPEC.md`, design docs, examples, conformance
files, and the `apps/web` docs and pages. During `0.1.0-beta.*`, keep contracts
clean and document breaking changes in `CHANGELOG.md`.

# Domain order

List domains as Core, Health, Fitness, Nutrition everywhere: docs navigation,
tables, package lists, code unions and switches, examples, site pages, and prose
("health, fitness, and nutrition"). Core comes first; Health, Fitness, and
Nutrition always follow in that order.

# Website

`fitdata.dev` serves the full documentation site, interactive validator, and
generated JSON Schemas from `apps/web`. Run `npm run dev:web` locally and
`npm run build:web` to verify production builds.

# Personal examples

Keep examples containing real personal health data under the ignored `.local/`
directory. Public examples and tests must use original synthetic data. Reference
the source locally when useful; do not copy personal reports into shipped packages.

# Communication

Use short, direct sentences. Prefer active voice and one term per concept.
