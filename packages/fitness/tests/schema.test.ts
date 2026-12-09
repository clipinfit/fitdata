import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, it } from "vitest";
import { z } from "zod";
import { fitnessRecordSchema, validateFitnessRecord } from "../src/index.js";

it("validates the exported JSON Schema with an independent validator", () => {
  const ajv = new Ajv2020({ strict: false });
  addFormats.default(ajv);
  const validate = ajv.compile(
    JSON.parse(
      readFileSync(
        new URL("../schemas/fitness.schema.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  const records = z
    .array(fitnessRecordSchema)
    .parse(
      JSON.parse(
        readFileSync(
          new URL("../../../examples/fitness.json", import.meta.url),
          "utf8",
        ),
      ).records,
    );
  for (const record of records)
    expect(validate(record), JSON.stringify(validate.errors)).toBe(true);
  const threshold = records.find((r) => r.kind === "fitness.threshold");
  if (!threshold) throw new Error("Missing threshold example");
  expect(validate({ ...threshold, quantity: { value: 240 } })).toBe(false);
  expect(validate({ ...threshold, extra: "unknown" })).toBe(false);
  const wrongUnit = { ...threshold, quantity: { value: 240, unit: "kg" } };
  expect(validate(wrongUnit)).toBe(true);
  expect(validateFitnessRecord(wrongUnit).ok).toBe(false);
});
