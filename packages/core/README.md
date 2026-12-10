# FitData core

Shared value schemas, identifiers, time, source references, provenance, the live-record
envelope, exact decimal comparison, strict JSON preflight (`inspectJson`), cycle-safe
`stripUndefined`, and validation results. Core also
owns common measurement rules and the reusable metric checker. Fitness owns its
record kinds and repetition rules. This package has no application or database dependency.

`convertQuantity({ value, from, to })` converts finite numeric values within a
reviewed unit subset. Mass, volume, and energy unit schemas are shared across
domains. Codes distinguish mass ounces, US fluid ounces, British fluid ounces,
and named cup measures. Unknown codes and conversions between dimensions fail.
The converter does not infer food density. Keep original quantities beside derived
values. Calculations use IEEE-754 arithmetic; this is not a general UCUM parser.

Package version: `0.1.0-beta.2`. Existing core wire schemas remain draft.1.

Schema version: `0.1.0-beta.2`. These are foundations, not a complete document
validator, complete unit registry, UCUM implementation, or clinical code resolver.

See the repository's [global direction](../../docs/design/global-spec-direction.md).
