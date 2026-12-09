import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, it } from "vitest";
import { validateDocument } from "../src/index.js";
import { example, findRecord, load } from "./helpers.js";

it("generated JSON Schema validates the independent examples", () => {
  const ajv = new Ajv2020({ strict: false });
  addFormats.default(ajv);
  const validate = ajv.compile(
    JSON.parse(
      readFileSync(
        new URL("../schemas/fitdata.schema.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  for (const name of [
    "fitness",
    "nutrition",
    "wearables",
    "history",
    "lab-result",
    "external-reference",
    "domains/health/complete-report",
  ])
    expect(
      validate(load(`examples/${name}.json`)),
      JSON.stringify(validate.errors),
    ).toBe(true);
  const d = example("wearables");
  const r = findRecord(d.records, "core.measurement");
  expect(
    validate({
      ...d,
      records: [{ ...r, value: { kind: "quantity", value: 72 } }],
    }),
  ).toBe(false);
  const invalidMeaning = {
    ...d,
    records: [{ ...r, value: { kind: "quantity", value: 72, unit: "mL" } }],
  };
  expect(validate(invalidMeaning)).toBe(true);
  expect(validateDocument(invalidMeaning).ok).toBe(false);
});
