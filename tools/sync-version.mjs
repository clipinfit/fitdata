// Propagate the root package.json version to every FitData-owned version label.
//
// release-please bumps only the root package.json, package-lock.json, and
// .release-please-manifest.json. This script then aligns packages, internal
// dependencies, schema and registry versions, examples, conformance files, and
// docs, appends the previous wire version to SUPPORTED_FORMAT_VERSIONS, promotes
// the CHANGELOG "Unreleased" section, and regenerates the JSON Schemas.
//
// Usage: node tools/sync-version.mjs [--no-schema]
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const runSchema = !process.argv.includes("--no-schema");

const read = (path) => readFile(new URL(path, root), "utf8");
const write = (path, text) => writeFile(new URL(path, root), text);

const rootPkg = JSON.parse(await read("package.json"));
const next = rootPkg.version;
const primitives = await read("packages/core/src/primitives.ts");
const current = primitives.match(/FITDATA_VERSION = "([^"]+)"/)?.[1];
if (!current) throw new Error("FITDATA_VERSION not found in primitives.ts.");

if (current === next) {
  console.log(`FitData versions already match ${next}.`);
  process.exit(0);
}
console.log(`Syncing FitData versions: ${current} -> ${next}`);

// Files where the previous version is history, not a label to replace. The
// lockfile is updated separately so external packages keep their versions.
const skip = new Set([
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  ".release-please-manifest.json",
  "release-please-config.json",
  "package-lock.json",
  "tools/sync-version.mjs",
]);
const tracked = execFileSync("git", ["ls-files", "-z"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter((path) => path && !skip.has(path));

// Match the whole version only: `0.1.0` must not match inside `10.1.0`,
// `0.1.0-beta.1`, or `0.1.0.1`. A leading `v` (tags) is allowed.
const escaped = current.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const versionPattern = new RegExp(
  `(?<![0-9.])${escaped}(?![0-9A-Za-z+-]|\\.[0-9A-Za-z])`,
  "g",
);

let changed = 0;
for (const path of tracked) {
  const buffer = await readFile(new URL(path, root));
  if (buffer.includes(0)) continue; // binary
  const text = buffer.toString("utf8");
  const updated = text.replace(versionPattern, next);
  if (updated === text) continue;
  await write(path, updated);
  changed += 1;
}
console.log(`Replaced ${current} in ${changed} files.`);

// Lockfile: only the workspace packages and their internal @fitdata/*
// dependencies. Entries under node_modules/ are external packages.
const lock = JSON.parse(await read("package-lock.json"));
lock.version = next;
for (const [key, entry] of Object.entries(lock.packages ?? {})) {
  if (key.startsWith("node_modules/") || key.includes("/node_modules/"))
    continue;
  if (key === "" || entry.version === current) entry.version = next;
  for (const field of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    for (const name of Object.keys(entry[field] ?? {})) {
      if (name.startsWith("@fitdata/") && entry[field][name] === current)
        entry[field][name] = next;
    }
  }
}
await write("package-lock.json", `${JSON.stringify(lock, null, 2)}\n`);

// Readers keep accepting every earlier wire version.
const schemaPath = "packages/sdk/src/schema.ts";
const schemaSource = await read(schemaPath);
const listPattern =
  /export const SUPPORTED_FORMAT_VERSIONS = \[([\s\S]*?)\] as const;/;
const listMatch = schemaSource.match(listPattern);
if (!listMatch) throw new Error(`SUPPORTED_FORMAT_VERSIONS not found.`);
const previous = [...listMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (!previous.includes(current)) previous.push(current);
const supported = [...previous, next];
await write(
  schemaPath,
  schemaSource.replace(
    listPattern,
    `export const SUPPORTED_FORMAT_VERSIONS = [\n${previous
      .map((version) => `  "${version}",\n`)
      .join("")}  FORMAT_VERSION,\n] as const;`,
  ),
);

const quoted = (version) => `"${version}"`;
const spec = await read("SPEC.md");
await write(
  "SPEC.md",
  spec.replace(
    /currently `\[[^\]]*\]`/,
    `currently \`[${supported.map(quoted).join(", ")}]\``,
  ),
);

const listProse = (items) =>
  items.length <= 1
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const documentDoc = "apps/web/content/docs/spec/document.mdx";
const documentText = await read(documentDoc);
await write(
  documentDoc,
  documentText.replace(
    /readers also accept [^)]*\)/,
    `readers also accept ${listProse(previous.map((v) => `\`${quoted(v)}\``))})`,
  ),
);

// Promote the curated Keep a Changelog section.
const changelog = await read("CHANGELOG.md");
if (!changelog.includes(`## [${next}]`)) {
  const date = new Date().toISOString().slice(0, 10);
  if (!changelog.includes("## [Unreleased]"))
    throw new Error('CHANGELOG.md has no "## [Unreleased]" section.');
  await write(
    "CHANGELOG.md",
    changelog.replace(
      "## [Unreleased]",
      `## [Unreleased]\n\n## [${next}] - ${date}`,
    ),
  );
}

if (runSchema) {
  execFileSync("npm", ["run", "schema"], { cwd: root, stdio: "inherit" });
}
console.log(`FitData versions synced to ${next}.`);
