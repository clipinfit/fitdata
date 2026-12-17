# Contributing to FitData

Thank you for your interest in FitData. All code, specifications, JSON Schemas,
and conformance vectors in this repository are licensed under the
[Apache-2.0 license](LICENSE) (Copyright 2026 CLIPIN FIT). Participation in this
project is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).

## Prerequisites

- Node.js 22 or later
- npm 11+

## Local workflow

```sh
npm ci
npm run check
```

`npm run check` runs Biome linting, TypeScript builds and typechecks for all five
packages, JSON Schema drift checks, unit and integration tests, the language-neutral
conformance vector suite, browser/tree-shaking smoke checks, offline tarball
packaging tests, and release alignment verification.

If you change a structural Zod schema, regenerate the Draft 2020-12 JSON Schemas:

```sh
npm run schema
```

To check the documentation site locally:

```sh
npm run dev:web
npm run typecheck --workspace=@fitdata/web
npm run build:web
```

## Contribution guidelines

1. **Keep domain order consistent:** list domains as **Core, Health, Fitness,
   Nutrition** across code, schemas, docs, and examples.
2. **Use synthetic data only:** never commit real personal health, workout,
   location, or laboratory records to public tests, fixtures, or examples.
3. **Update all affected surfaces together:** schema or contract changes should
   update the relevant `SPEC.md`, package `README.md`, generated JSON Schema,
   conformance vectors (`conformance/`), and `apps/web` documentation in the same PR.
4. **Proposing new metrics, fields, or profiles:** open an issue describing the
   use case, unit semantics (UCUM), and concrete JSON examples before submitting
   a breaking or normative PR. See [GOVERNANCE.md](GOVERNANCE.md).
5. **Formatting:** run `npm run format` (Biome) before opening a pull request.

## Releases

FitData uses [release-please](https://github.com/googleapis/release-please) for
version bumps.

1. Use [Conventional Commits](https://www.conventionalcommits.org/) in PR titles
   and commit messages (`feat:`, `fix:`, `docs:`, `chore:`). Mark breaking
   changes with `!` or a `BREAKING CHANGE:` footer.
2. Add curated notes to the `[Unreleased]` section of `CHANGELOG.md` in the same
   PR.
3. On each push to `main`, the Release Please workflow opens or updates a release
   PR. During the beta, `feat` and `fix` commits and breaking changes bump
   the prerelease number (`-beta.N` to `-beta.N+1`). For the first stable
   release, set `"prerelease": false` in `release-please-config.json`; the next
   release PR then proposes the version without the `-beta.N` suffix. To force a specific version, add a
   `Release-As: <version>` footer to a commit on `main`.
4. The workflow runs `npm run version:sync` on the release PR branch. The script
   aligns every package, internal dependency, schema, registry, mapper,
   producer, example, conformance, and documentation version label, keeps the
   previous wire version in `SUPPORTED_FORMAT_VERSIONS`, promotes the
   `[Unreleased]` CHANGELOG section, and regenerates the JSON Schemas. Then it
   runs `npm run check`.
5. Merging the release PR creates the `vX.Y.Z` tag and the GitHub prerelease.
   Publish the packages to npm by hand after the merge.

The release PR is opened and updated with the default `GITHUB_TOKEN`, so the CI
workflow may not run on it automatically. The Release Please workflow runs
`npm run check` itself before it pushes the synced files.
