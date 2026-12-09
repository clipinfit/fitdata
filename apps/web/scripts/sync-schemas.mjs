import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "../../..");
const outDir = resolve(scriptDir, "../public/schemas");

const copies = [
  {
    src: resolve(repoRoot, "packages/sdk/schemas/fitdata.schema.json"),
    dest: resolve(outDir, "fitdata.schema.json"),
  },
  {
    src: resolve(repoRoot, "packages/core/schemas/core.schema.json"),
    dest: resolve(outDir, "core.schema.json"),
  },
  {
    src: resolve(repoRoot, "packages/health/schemas/health.schema.json"),
    dest: resolve(outDir, "health.schema.json"),
  },
  {
    src: resolve(repoRoot, "packages/fitness/schemas/fitness.schema.json"),
    dest: resolve(outDir, "fitness.schema.json"),
  },
  {
    src: resolve(repoRoot, "packages/nutrition/schemas/nutrition.schema.json"),
    dest: resolve(outDir, "nutrition.schema.json"),
  },
];

await mkdir(outDir, { recursive: true });
await Promise.all(copies.map(({ src, dest }) => copyFile(src, dest)));

const { canonicalLabRegistry } = await import("@fitdata/health/lab-registry");
await writeFile(
  resolve(outDir, "lab-registry.json"),
  `${JSON.stringify(canonicalLabRegistry, null, 2)}\n`,
);

process.stdout.write(
  `Synced ${copies.length} JSON Schemas and lab-registry.json to apps/web/public/schemas/\n`,
);
