import { validateFitnessRecord } from "@fitdata/fitness";
import { expect, it } from "vitest";
import { validateDocument } from "../src/index.js";
import { example, findRecord } from "./helpers.js";

it("composes standalone fitness records without changing their serialized form", () => {
  const document = example("fitness");
  const result = validateDocument(document);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value).toEqual(document);
  for (const record of result.value.records) {
    const single = validateFitnessRecord(record);
    expect(single.ok).toBe(true);
    if (single.ok) expect(single.value).toEqual(record);
  }
  expect(result.issues.some((i) => i.code === "references_unchecked")).toBe(
    false,
  );
});

it("keeps version, subject, and kind checks at the document boundary", () => {
  const document = example("fitness");
  const workout = findRecord(document.records, "fitness.workout");
  const routine = findRecord(document.records, "fitness.routine");
  const food = findRecord(example("nutrition").records, "nutrition.food");
  for (const [records, code] of [
    [[{ ...routine, version: "2" }, workout], "missing_reference"],
    [
      [{ ...routine, subject: "demo:someone_else" }, workout],
      "reference_subject",
    ],
    [
      [
        food,
        {
          ...workout,
          routine: { id: food.id, version: food.version },
        },
      ],
      "reference_kind",
    ],
  ]) {
    expect(
      validateDocument({ ...document, records }).issues.map((i) => i.code),
    ).toContain(code);
  }
});

it("allows any rider's workout to reference a subject-free routine", () => {
  const document = example("fitness");
  const timelineRoutine = document.records.find(
    (r) => r.kind === "fitness.routine" && r.id === "example:five-minute-climb",
  );
  if (!timelineRoutine) throw new Error("Missing timeline routine");
  const workout = {
    kind: "fitness.workout",
    id: "demo:climb-ride",
    revision: 1,
    subject: "demo:rider-2",
    sport: "fitdata:indoor_cycling",
    interval: { start: "2026-11-29T08:00:00Z", durationSeconds: 300 },
    status: "completed",
    routine: { id: "example:five-minute-climb", version: "1" },
    metrics: [{ metric: "fitdata:power_mean", value: 185, unit: "W" }],
  };
  expect(
    validateDocument({
      format: "fitdata",
      version: "0.1.0-beta.2",
      references: "closed",
      records: [timelineRoutine, workout],
    }).ok,
  ).toBe(true);
});

it("deduplicates unknown-metric warnings across fitness and other domains", () => {
  const document = example("fitness");
  const threshold = findRecord(document.records, "fitness.threshold");
  const measurement = findRecord(
    example("wearables").records,
    "core.measurement",
  );
  const result = validateDocument({
    ...document,
    records: [
      { ...threshold, metric: "vendor:unknown" },
      { ...measurement, metric: "vendor:unknown" },
    ],
  });
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code === "unknown_metric")).toHaveLength(
    1,
  );
});
