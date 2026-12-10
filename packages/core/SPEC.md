# FitData Core Specification

Status: implemented draft (`0.1.0-beta.2`).

`@fitdata/core` defines shared primitives, UCUM units, the canonical measurement
vocabulary, optional-ownership envelopes, strict JSON preflight (`inspectJson`)
with an explicit `stripUndefined` helper, and four domain-neutral record kinds.
Domain records (health, fitness, nutrition) build on these primitives in their
own packages.

## Shared Envelopes

- **Revisioned envelope** (`id`, positive integer `revision`) for personal or
  event records.
- **Versioned envelope** (`id` as namespaced code, string `version`) for
  reusable definitions and templates.
- Optional shared metadata: `subject`, `recordedAt`, `provenance` (`manual`,
  `sensor`, `imported`, `estimated`, `derived` with optional `actor` and
  `confidence` and string or structured `device`), `links` (core relations plus
  namespaced relations targeting revisioned or versioned references), `media`
  (HTTP/HTTPS URL attachments), `tags`, `notes`, and namespaced `extensions`.

## Core Record Kinds

| Kind               | Meaning                                                                                                                                                                      | Key Semantic Rules                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `core.measurement` | Point, interval, or date-scoped reading with optional `laterality` (`left`, `right`, `bilateral`)                                                                            | Known metrics enforce reviewed UCUM units, bounds, and integer constraints                                       |
| `core.series`      | Multi-channel regular or irregular time series with `resolution` (`source` or `downsampled`) and optional `chunkIndex`                                                       | Offsets strictly increasing, within `interval.durationSeconds`, matching sample count and channel width          |
| `core.summary`     | Daily, interval, or meal rollup carrying scalar `metrics`, multi-stat `rollups` (`mean`, `min`, `max`, `sum`, `last`, `lastAt`, `count`, `weighting`), or qualified `totals` | Daily scope requires `date` time; interval scope requires `interval` time; `min <= max`; weighting requires mean |
| `core.tombstone`   | Deletion marker for `{ id, revision }` with optional `targetKind`                                                                                                            | Cannot be referenced by live records; `targetKind` must match prior revisions if present                         |
