import { mkdir, readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { documentSchema, FORMAT_VERSION } from "../src/schema.js";

const schema = z.toJSONSchema(documentSchema, {
  target: "draft-2020-12",
  reused: "ref",
});
const schemaId = `https://fitdata.dev/schemas/${FORMAT_VERSION}/fitdata.schema.json`;
const content = `${JSON.stringify(
  {
    $id: schemaId,
    ...schema,
    title: "FitData document schema",
    description:
      "Structural Draft 2020-12 JSON Schema for FitData documents. Also run FitData semantic and graph validation; see SPEC.md.",
  },
  null,
  2,
)}\n`;
const path = new URL("../schemas/fitdata.schema.json", import.meta.url);
if (process.argv.includes("--check")) {
  if ((await readFile(path, "utf8")) !== content)
    throw new Error("Schema is stale. Run npm run schema.");
} else {
  await mkdir(new URL("../schemas/", import.meta.url), { recursive: true });
  await writeFile(path, content);
}
