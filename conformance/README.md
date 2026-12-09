# FitData Conformance Suite

Language-agnostic JSON test vectors for validating FitData `0.1.0-beta.1`
implementations. Any implementation in TypeScript, Python, Go, Swift, or Rust
can run these fixtures against the manifest in [index.json](index.json).

## Structure

- `vectors/` — Minimum-core conformance vectors testing structural rules,
  semantic invariants, profile enforcement, and negative failure codes.
- `corpus/` — Extended real-world methodology corpus spanning indoor cycling
  timelines, HYROX, CrossFit rep ladders, coaching programs/assignments,
  wearable segments/zones/rollups, menstrual cycles, readiness & gut symptoms,
  nutrition snapshots/recipes/allergens, and clinical LOINC lab panels.

## Running locally

```sh
npm run vectors
```

The runner checks every valid vector against both the draft-2020-12 JSON Schema
(using AJV) and `fitdata.validateDocument`, plus JSONL round-trip equivalence.
Every invalid vector must fail validation with the expected semantic error code.
