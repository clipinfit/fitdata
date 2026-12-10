import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = await mkdtemp(join(tmpdir(), "fitdata-package-"));
try {
  const [zodPacked] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", directory],
      { cwd: join(root, "node_modules/zod"), encoding: "utf8" },
    ),
  );
  const zodTarball = join(directory, zodPacked.filename);
  const tarballs = [zodTarball];
  const fitnessTarballs = [zodTarball];
  for (const name of ["core", "health", "fitness", "nutrition", "sdk"]) {
    const packed = JSON.parse(
      execFileSync(
        "npm",
        ["pack", "--json", "--ignore-scripts", "--pack-destination", directory],
        { cwd: join(root, "packages", name), encoding: "utf8" },
      ),
    );
    assert.equal(packed.length, 1);
    const [pkg] = packed;
    assert.ok(pkg.files.some((file) => file.path === "dist/index.d.ts"));
    assert.ok(pkg.files.some((file) => file.path === "LICENSE"));
    assert.ok(pkg.files.some((file) => file.path === "NOTICE"));
    if (name === "health") {
      assert.ok(
        pkg.files.some((file) => file.path === "dist/lab-registry/data.json"),
      );
      assert.ok(
        pkg.files.some((file) => file.path === "LOINC_short_license.txt"),
      );
    }
    assert.ok(pkg.files.some((file) => file.path.startsWith("schemas/")));
    if (name === "fitness")
      assert.ok(pkg.files.some((file) => file.path === "SPEC.md"));
    assert.ok(
      !pkg.files.some((file) =>
        /^(tests|examples|docs|node_modules)\//.test(file.path),
      ),
    );
    tarballs.push(join(directory, pkg.filename));
    if (name === "core" || name === "fitness")
      fitnessTarballs.push(join(directory, pkg.filename));
  }
  const fitnessConsumer = join(directory, "fitness-consumer");
  await mkdir(fitnessConsumer);
  await writeFile(
    join(fitnessConsumer, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  execFileSync(
    "npm",
    [
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      ...fitnessTarballs,
    ],
    { cwd: fitnessConsumer, stdio: "pipe" },
  );
  await writeFile(
    join(fitnessConsumer, "fitness.json"),
    await readFile(join(root, "examples/fitness.json")),
  );
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
import { readFileSync } from 'node:fs';
import { validateFitnessRecord } from '@fitdata/fitness';
for (const record of JSON.parse(readFileSync('fitness.json', 'utf8')).records) {
  if (!validateFitnessRecord(record).ok) throw new Error('Standalone fitness validation failed');
}
`,
    ],
    { cwd: fitnessConsumer, stdio: "inherit" },
  );
  const consumer = join(directory, "consumer");
  await mkdir(consumer);
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  execFileSync(
    "npm",
    [
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      ...tarballs,
    ],
    { cwd: consumer, stdio: "pipe" },
  );
  for (const [name, source] of [
    ["fitness", "examples/fitness.json"],
    ["food", "examples/domains/nutrition/food.json"],
    ["intake", "examples/domains/nutrition/food-intake.json"],
    ["quick", "examples/domains/nutrition/quick-intake.json"],
    ["meal", "examples/domains/nutrition/meal.json"],
    ["lab", "examples/domains/health/result.json"],
    ["report", "examples/domains/health/complete-report.json"],
  ]) {
    await writeFile(
      join(consumer, `${name}.json`),
      await readFile(join(root, source)),
    );
  }
  await writeFile(
    join(consumer, "consumer.mts"),
    `import { readFileSync } from 'node:fs';
import { parseDocument, stripUndefined, type FitDataDocument } from '@fitdata/sdk';
import { parseDocument as parseDocumentCore } from '@fitdata/sdk/core';
import { mapStravaActivities } from '@fitdata/sdk/mappers';
import { compareDecimal, convertQuantity, recordEnvelopeSchema } from '@fitdata/core';
import { FITNESS_SPORTS, getActiveSegmentAt, timelineStructureSchema, validateFitnessRecord, plannedSetSchema, performedSetSchema, type Workout } from '@fitdata/fitness';
import { createRequire } from 'node:module';
import { validateNutritionRecord, validateMealEntries, type Food, type FoodIntake, type Meal } from '@fitdata/nutrition';
import { createFoodIntake } from '@fitdata/nutrition/calculations';
import { validateHealthRecord, findLabTestsByLoinc, getBiomarker, type LabResult } from '@fitdata/health';
import { canonicalLabRegistry } from '@fitdata/health/lab-registry';
const parsed = parseDocument(readFileSync('fitness.json', 'utf8'));
if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
if (!parseDocumentCore(readFileSync('fitness.json', 'utf8')).ok) throw new Error('@fitdata/sdk/core parseDocument failed');
if ('x' in stripUndefined({ a: 1, x: undefined })) throw new Error('stripUndefined export failed');
const document: FitDataDocument = parsed.value;
if (document.records.length !== 5) throw new Error('Missing fitness records');
const timelineRoutine = document.records.find(r => r.kind === 'fitness.routine' && r.structure.kind === 'timeline');
if (!timelineRoutine || timelineRoutine.kind !== 'fitness.routine' || timelineRoutine.structure.kind !== 'timeline' || !timelineStructureSchema.safeParse(timelineRoutine.structure).success || !getActiveSegmentAt(timelineRoutine.structure, 0) || FITNESS_SPORTS.indoor_cycling !== 'fitdata:indoor_cycling') throw new Error('Fitness timeline/codes export failed');
const workoutRecord = document.records.find(r => r.kind === 'fitness.workout');
const fitnessResult = validateFitnessRecord(workoutRecord);
if (!fitnessResult.ok || fitnessResult.value.kind !== 'fitness.workout') throw new Error('Fitness package validation failed');
const workout: Workout = fitnessResult.value;
if (!recordEnvelopeSchema.safeParse({ id: workout.id, revision: workout.revision, subject: workout.subject, recordedAt: workout.recordedAt, provenance: workout.provenance }).success) throw new Error('Shared envelope failed');
if (!workout.steps || !performedSetSchema.safeParse(workout.steps[0]).success) throw new Error('Performed set export failed');
const routine = document.records.find(r => r.kind === 'fitness.routine' && r.structure.kind === 'steps');
if (!routine || routine.kind !== 'fitness.routine' || routine.structure.kind !== 'steps' || !plannedSetSchema.safeParse(routine.structure.steps[0]).success) throw new Error('Planned set export failed');
const schema = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@fitdata/fitness/schema.json'), 'utf8'));
if (schema.title !== 'FitData fitness schema') throw new Error('Fitness JSON Schema export failed');
const mapped = mapStravaActivities([], {subject:'test:athlete', importedAt:'2026-11-01T10:00:00Z', revision:1, mode:'strict'});
if (mapped.status !== 'complete') throw new Error('Mapper export failed');
const food = validateNutritionRecord(JSON.parse(readFileSync('food.json', 'utf8')));
if (!food.ok || food.value.kind !== 'nutrition.food') throw new Error('Invalid food');
const definition: Food = food.value;
if (definition.compositions.length !== 2) throw new Error('Missing compositions');
const calculated = createFoodIntake({food: definition, compositionId: 'dry-label', consumed: {kind: 'serving', amount: 2, servingId: 'scoop'}});
if (!calculated.ok) throw new Error('Food calculation export failed');
const intake: FoodIntake = calculated.value;
if (intake.nutrition.kind !== 'calculated' || intake.nutrition.resolvedAmount.amount !== 40) throw new Error('Serving calculation failed');
const linked = validateMealEntries({meal: JSON.parse(readFileSync('meal.json', 'utf8')), entries: [JSON.parse(readFileSync('intake.json', 'utf8')), JSON.parse(readFileSync('quick.json', 'utf8'))]});
if (!linked.ok) throw new Error('Meal relationship export failed');
const meal: Meal = linked.value.meal;
if (meal.entries.length !== 2) throw new Error('Meal entries missing');
const ounces = convertQuantity({value: 1, from: '[oz_av]', to: 'g'});
if (!ounces.ok || ounces.value.value !== 28.349523125) throw new Error('Shared units export failed');
const labResult = validateHealthRecord(JSON.parse(readFileSync('lab.json', 'utf8')), { labRegistry: canonicalLabRegistry });
if (!labResult.ok || labResult.value.kind !== 'health.lab_result') throw new Error('Invalid lab');
const typedResult: LabResult = labResult.value;
if (typedResult.test.kind !== 'identified') throw new Error('Lab result lost its test');
const reportDoc = parseDocument(readFileSync('report.json', 'utf8'));
if (!reportDoc.ok || reportDoc.value.records.filter(r => r.kind === 'health.lab_result').length !== 22) throw new Error('Complete report document export failed');
const labRegistry = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@fitdata/health/lab-registry.json'), 'utf8'));
if (labRegistry.version !== '0.1.0-beta.2' || labRegistry.biomarkers.length !== 55 || labRegistry.tests.length !== 87) throw new Error('Registry JSON export failed');
const glucoseTests = findLabTestsByLoinc('2345-7', canonicalLabRegistry);
if (glucoseTests.length !== 1 || !getBiomarker({ id: 'fitdata:glucose', version: '1' }, canonicalLabRegistry)) throw new Error('Registry lookup exports failed');
if (compareDecimal('0.10000000000000001', '0.1') !== 1) throw new Error('Lost digits');
`,
  );
  execFileSync(
    process.execPath,
    [
      join(root, "node_modules/typescript/bin/tsc"),
      "--outDir",
      "compiled",
      "--strict",
      "--skipLibCheck",
      "--module",
      "nodenext",
      "--target",
      "ES2022",
      "--typeRoots",
      join(root, "node_modules/@types"),
      "--types",
      "node",
      "consumer.mts",
    ],
    { cwd: consumer, stdio: "inherit" },
  );
  execFileSync(process.execPath, ["compiled/consumer.mjs"], {
    cwd: consumer,
    stdio: "inherit",
  });
  process.stdout.write(
    "Standalone fitness and all five packed packages installed offline; runtime imports and consumer types passed.\n",
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
