import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  parseDocument,
  parseJsonLines,
  serializeJsonLines,
} from "@fitdata/sdk";
import { mapStravaActivities } from "@fitdata/sdk/mappers";
import { build } from "esbuild";

const source = JSON.parse(
  await readFile(
    new URL("../packages/sdk/tests/fixtures/strava.json", import.meta.url),
    "utf8",
  ),
);
const result = mapStravaActivities(source, {
  subject: "demo:athlete",
  importedAt: "2026-11-01T10:00:00Z",
  revision: 1,
  mode: "strict",
});
assert.equal(result.status, "complete");
assert.ok("document" in result);
assert.equal(parseJsonLines(serializeJsonLines(result.document)).ok, true);
assert.equal(
  parseDocument(
    await readFile(
      new URL("../examples/fitness.json", import.meta.url),
      "utf8",
    ),
  ).ok,
  true,
);
const bundled = await build({
  stdin: {
    contents:
      'export * from "@fitdata/sdk"; export * from "@fitdata/sdk/mappers"; export * from "@fitdata/core"; export * from "@fitdata/health"; export * from "@fitdata/health/lab-registry"; export * from "@fitdata/fitness"; export * from "@fitdata/nutrition";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "browser",
  format: "esm",
  metafile: true,
});
assert.ok(bundled.outputFiles.length > 0);
assert.ok(
  !Object.keys(bundled.metafile.inputs).some((path) =>
    path.startsWith("node:"),
  ),
);
const fitnessBundle = await build({
  stdin: {
    contents: 'export * from "@fitdata/fitness";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "browser",
  format: "esm",
  metafile: true,
});
assert.ok(
  !Object.keys(fitnessBundle.metafile.inputs).some((path) =>
    /packages\/(sdk|health|nutrition)\//.test(path),
  ),
);
const healthBundle = await build({
  stdin: {
    contents: 'export * from "@fitdata/health";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "browser",
  format: "esm",
  metafile: true,
});
assert.ok(
  !Object.keys(healthBundle.metafile.inputs).some((path) =>
    path.includes("lab-registry"),
  ),
  "The @fitdata/health root must not load the packaged lab registry.",
);
const wearablesMapperBundle = await build({
  stdin: {
    contents: 'export { mapWearablesPoints } from "@fitdata/sdk/mappers";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  write: false,
  platform: "browser",
  format: "esm",
  metafile: true,
});
assert.ok(
  !Object.keys(wearablesMapperBundle.metafile.inputs).some((path) =>
    path.includes("lab-registry"),
  ),
  "The @fitdata/sdk/mappers wearable entry point must not load the clinical lab registry.",
);
const sdkCoreBundle = await build({
  stdin: {
    contents: 'export * from "@fitdata/sdk/core";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  write: false,
  platform: "browser",
  format: "esm",
  metafile: true,
});
assert.ok(
  !Object.keys(sdkCoreBundle.metafile.inputs).some((path) =>
    path.includes("lab-registry"),
  ),
  "The @fitdata/sdk/core entry point must not load the clinical lab registry.",
);
process.stdout.write(
  "Built-package imports, JSONL round trip, browser bundle, isolated fitness bundle, registry-free health bundle, registry-free wearables mapper, and registry-free @fitdata/sdk/core bundle passed.\n",
);
