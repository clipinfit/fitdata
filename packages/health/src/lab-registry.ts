import data from "./lab-registry/data.json" with { type: "json" };
import { validateLabRegistry } from "./registry.js";

// The packaged JSON crosses a boundary once. Invalid reference data fails on import.
const parsed = validateLabRegistry(data);
if (!parsed.ok)
  throw new Error(
    `Invalid packaged lab registry: ${JSON.stringify(parsed.issues)}`,
  );
function freeze(value: unknown): void {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
}
freeze(parsed.value);

/** The packaged, LOINC-mapped canonical lab registry. */
export const canonicalLabRegistry = parsed.value;
