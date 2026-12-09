import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, it } from "vitest";
import { labResultSchema } from "../src/index.js";
import { validateLab } from "./helpers.js";

it("checks generated lab structure independently and keeps semantic checks separate", () => {
  const ajv = new Ajv2020({ strict: false });
  addFormats.default(ajv);
  const check = ajv.compile(
    JSON.parse(
      readFileSync(
        new URL("../schemas/health.schema.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  const result = labResultSchema.parse(
    JSON.parse(
      readFileSync(
        new URL(
          "../../../examples/domains/health/result.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );
  expect(check(result), JSON.stringify(check.errors)).toBe(true);
  expect(
    check({
      ...result,
      value: { kind: "quantity", value: "0.10", unit: "mg/L" },
    }),
  ).toBe(false);
  const range = result.referenceRanges[0];
  if (!range) throw new Error("Missing range");
  const mismatch = {
    ...result,
    referenceRanges: [{ ...range, unit: "mmol/L" }],
  };
  expect(check(mismatch)).toBe(true);
  expect(validateLab(mismatch).ok).toBe(false);
});
