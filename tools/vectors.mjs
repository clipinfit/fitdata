import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  parseJsonLines,
  serializeJsonLines,
  validateDocument,
} from "@fitdata/sdk";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = new URL("../conformance/", import.meta.url);
const manifest = JSON.parse(
  await readFile(new URL("index.json", root), "utf8"),
);
const schema = JSON.parse(
  await readFile(
    new URL("../packages/sdk/schemas/fitdata.schema.json", import.meta.url),
    "utf8",
  ),
);

const ajv = new Ajv2020({ strict: false });
addFormats.default(ajv);
const validateSchema = ajv.compile(schema);

let passed = 0;
for (const entry of manifest.vectors) {
  const payload = JSON.parse(await readFile(new URL(entry.path, root), "utf8"));
  const structuralOk = Boolean(validateSchema(payload));
  if (entry.expectedStructural === "valid") {
    assert.equal(
      structuralOk,
      true,
      `JSON Schema rejected structurally valid vector ${entry.path}: ${JSON.stringify(validateSchema.errors)}`,
    );
  } else if (entry.expectedStructural === "invalid") {
    assert.equal(
      structuralOk,
      false,
      `JSON Schema wrongly accepted structurally invalid vector ${entry.path}`,
    );
  }
  const result = validateDocument(payload);
  if (entry.expected === "valid") {
    assert.equal(
      structuralOk,
      true,
      `JSON Schema rejected valid vector ${entry.path}: ${JSON.stringify(validateSchema.errors)}`,
    );
    assert.equal(
      result.ok,
      true,
      `validateDocument rejected valid vector ${entry.path}: ${JSON.stringify(result.issues)}`,
    );
    if (result.ok) {
      const rt = parseJsonLines(serializeJsonLines(result.value));
      assert.equal(
        rt.ok,
        true,
        `JSONL round-trip failed for ${entry.path}: ${JSON.stringify(rt.issues)}`,
      );
      if (rt.ok) assert.deepEqual(rt.value, result.value);
    }
  } else {
    assert.equal(
      result.ok,
      false,
      `validateDocument wrongly accepted invalid vector ${entry.path}`,
    );
    const codes = result.issues.map((i) => i.code);
    for (const expectedCode of entry.expectedCodes ?? []) {
      assert.ok(
        codes.includes(expectedCode),
        `Invalid vector ${entry.path} expected code ${expectedCode}, got ${JSON.stringify(codes)}`,
      );
    }
  }
  passed++;
}
process.stdout.write(
  `Conformance suite passed: ${passed} vectors verified (${manifest.vectors.filter((v) => v.group === "core").length} core, ${manifest.vectors.filter((v) => v.group === "corpus").length} corpus).\n`,
);
