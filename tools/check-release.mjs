import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { CORE_SCHEMA_VERSION, FITDATA_VERSION } from "@fitdata/core";
import { FITNESS_SCHEMA_VERSION } from "@fitdata/fitness";
import { HEALTH_SCHEMA_VERSION } from "@fitdata/health";
import { canonicalLabRegistry } from "@fitdata/health/lab-registry";
import {
  CANONICAL_NUTRIENT_VERSION,
  canonicalNutrientRegistry,
  NUTRITION_SCHEMA_VERSION,
} from "@fitdata/nutrition";
import { documentHeader, FORMAT_VERSION } from "@fitdata/sdk";
import { mapperVersion } from "@fitdata/sdk/mappers";

const root = new URL("../", import.meta.url);
const rootPkg = JSON.parse(
  await readFile(new URL("package.json", root), "utf8"),
);
const expectedRepoUrl = "git+https://github.com/clipinfit/fitdata.git";
const privatePackages = new Set([rootPkg.name]);
const files = [new URL("package.json", root)];

for (const dir of ["packages", "apps"]) {
  for (const entry of await readdir(new URL(`${dir}/`, root), {
    withFileTypes: true,
  })) {
    if (!entry.isDirectory()) continue;
    const manifestUrl = new URL(`${dir}/${entry.name}/package.json`, root);
    files.push(manifestUrl);
    if (dir === "apps") {
      const appPkg = JSON.parse(await readFile(manifestUrl, "utf8"));
      privatePackages.add(appPkg.name);
    }
  }
}

const manifests = await Promise.all(
  files.map(async (file) => JSON.parse(await readFile(file, "utf8"))),
);
const names = new Set(manifests.map((p) => p.name));

for (const pkg of manifests) {
  assert.equal(
    pkg.version,
    FITDATA_VERSION,
    `${pkg.name} version (${pkg.version}) does not match ${FITDATA_VERSION}.`,
  );
  assert.equal(
    pkg.license,
    "Apache-2.0",
    `${pkg.name} must declare Apache-2.0 license.`,
  );
  if (privatePackages.has(pkg.name)) {
    assert.equal(pkg.private, true, `${pkg.name} must remain private.`);
  } else {
    assert.notEqual(
      pkg.private,
      true,
      `Publishable package ${pkg.name} must not be marked private.`,
    );
    assert.equal(
      pkg.publishConfig?.access,
      "public",
      `Publishable package ${pkg.name} must set publishConfig.access = "public".`,
    );
    assert.equal(
      pkg.author,
      "CLIPIN FIT",
      `Publishable package ${pkg.name} must declare author "CLIPIN FIT".`,
    );
    assert.equal(
      pkg.repository?.url,
      expectedRepoUrl,
      `Publishable package ${pkg.name} repository.url must target ${expectedRepoUrl}.`,
    );
  }
  for (const field of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    for (const [name, version] of Object.entries(pkg[field] ?? {})) {
      if (names.has(name))
        assert.equal(
          version,
          FITDATA_VERSION,
          `${pkg.name} has a mismatched internal dependency (${name}: ${version}).`,
        );
    }
  }
}

for (const value of [
  CORE_SCHEMA_VERSION,
  HEALTH_SCHEMA_VERSION,
  FITNESS_SCHEMA_VERSION,
  NUTRITION_SCHEMA_VERSION,
  FORMAT_VERSION,
  mapperVersion,
  documentHeader.producer?.version,
  canonicalLabRegistry.version,
  canonicalNutrientRegistry.version,
]) {
  assert.equal(
    value,
    FITDATA_VERSION,
    `FitData release labels must match ${FITDATA_VERSION}.`,
  );
}

// Canonical nutrient definitions must remain independently versioned from package releases.
for (const nutrient of canonicalNutrientRegistry.nutrients) {
  assert.equal(
    nutrient.version,
    CANONICAL_NUTRIENT_VERSION,
    `Canonical nutrient ${nutrient.id} must use independent version ${CANONICAL_NUTRIENT_VERSION}.`,
  );
}

// Verify generated JSON Schema $id URIs across all 5 packages.
const schemaChecks = [
  ["packages/core/schemas/core.schema.json", "core.schema.json"],
  ["packages/health/schemas/health.schema.json", "health.schema.json"],
  ["packages/fitness/schemas/fitness.schema.json", "fitness.schema.json"],
  ["packages/nutrition/schemas/nutrition.schema.json", "nutrition.schema.json"],
  ["packages/sdk/schemas/fitdata.schema.json", "fitdata.schema.json"],
];
for (const [relPath, filename] of schemaChecks) {
  const schema = JSON.parse(await readFile(new URL(relPath, root), "utf8"));
  assert.equal(
    schema.$id,
    `https://fitdata.dev/schemas/${FITDATA_VERSION}/${filename}`,
    `${relPath} must declare immutable $id for ${FITDATA_VERSION}.`,
  );
}

// Verify conformance manifest alignment.
const conformanceManifest = JSON.parse(
  await readFile(new URL("conformance/index.json", root), "utf8"),
);
assert.equal(
  conformanceManifest.version,
  FITDATA_VERSION,
  `conformance/index.json version must match ${FITDATA_VERSION}.`,
);

process.stdout.write(
  `Release check passed: all packages, schemas ($id), registries, mappers, conformance, and manifests align at ${FITDATA_VERSION} (Apache-2.0).\n`,
);
