## Summary

<!-- Explain what this PR changes and why. -->

## Checklist

- [ ] `npm run check` passes (lint, builds, typechecks, schema drift, tests, conformance vectors, smoke, pack check, release check)
- [ ] `npm run schema` run if any structural Zod schema changed
- [ ] `npm run typecheck --workspace=@fitdata/web` and `npm run build:web` pass if docs or web changed
- [ ] Specs, READMEs, conformance vectors, and `apps/web` docs updated in the same pass
- [ ] Domain order preserved as **Core, Health, Fitness, Nutrition**
- [ ] Only synthetic data used (no personal health, laboratory, or location records)
