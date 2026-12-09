import { mkdir, readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import {
  coreRecordSchema,
  FITDATA_VERSION,
} from "../packages/core/src/index.js";
import { fitnessRecordSchema } from "../packages/fitness/src/index.js";
import { healthRecordSchema } from "../packages/health/src/index.js";
import { nutritionRecordSchema } from "../packages/nutrition/src/index.js";

const domain = process.argv[2];
if (
  domain !== "core" &&
  domain !== "health" &&
  domain !== "fitness" &&
  domain !== "nutrition"
)
  throw new Error("Expected core, health, fitness, or nutrition.");

const schema =
  domain === "core"
    ? coreRecordSchema
    : domain === "nutrition"
      ? nutritionRecordSchema
      : domain === "fitness"
        ? fitnessRecordSchema
        : healthRecordSchema;
const directory = new URL(`../packages/${domain}/schemas/`, import.meta.url);
const filename = `${domain}.schema.json`;
const schemaId = `https://fitdata.dev/schemas/${FITDATA_VERSION}/${filename}`;
const content = `${JSON.stringify(
  {
    $id: schemaId,
    ...z.toJSONSchema(schema, {
      target: "draft-2020-12",
      reused: "ref",
    }),
    title: `FitData ${domain} schema`,
    description:
      "Structural schema for FitData domain records. Also run semantic and document reference validation.",
  },
  null,
  2,
)}\n`;
const file = new URL(filename, directory);
if (process.argv.includes("--check")) {
  if ((await readFile(file, "utf8")) !== content)
    throw new Error(`${filename} is stale. Run npm run schema.`);
} else {
  await mkdir(directory, { recursive: true });
  await writeFile(file, content);
}
