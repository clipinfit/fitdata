import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  exerciseSchema,
  fitnessRecordSchema,
  performedSetSchema,
  plannedSetSchema,
  validateFitnessRecord,
} from "../src/index.js";

const records = z
  .array(fitnessRecordSchema)
  .parse(
    JSON.parse(
      readFileSync(
        new URL("../../../examples/fitness.json", import.meta.url),
        "utf8",
      ),
    ).records,
  );
const routine = records.find(
  (r): r is Extract<typeof r, { kind: "fitness.routine" }> =>
    r.kind === "fitness.routine" && r.structure.kind === "steps",
);
const timelineRoutine = records.find(
  (r): r is Extract<typeof r, { kind: "fitness.routine" }> =>
    r.kind === "fitness.routine" && r.structure.kind === "timeline",
);
const workout = records.find(
  (r): r is Extract<typeof r, { kind: "fitness.workout" }> =>
    r.kind === "fitness.workout",
);
const threshold = records.find(
  (r): r is Extract<typeof r, { kind: "fitness.threshold" }> =>
    r.kind === "fitness.threshold",
);
if (
  routine?.structure.kind !== "steps" ||
  timelineRoutine?.structure.kind !== "timeline" ||
  !workout ||
  !threshold
)
  throw new Error("Missing fitness examples");
const planned = routine.structure.steps[0];
const performed = workout.steps?.[0];
if (!planned || !performed) throw new Error("Missing set examples");
const codes = (input: unknown) =>
  validateFitnessRecord(input).issues.map((i) => i.code);

describe("standalone fitness contract", () => {
  it.each(records)("validates and preserves $id", (record) => {
    const result = validateFitnessRecord(record);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(record);
  });
  it("validates a subject-free indoor cycling timeline routine with ramps and cues", () => {
    expect(timelineRoutine.subject).toBeUndefined();
    expect(validateFitnessRecord(timelineRoutine).ok).toBe(true);
    expect(codes(timelineRoutine)).not.toContain("references_unchecked");
  });
  it("rejects overlapping segments, out-of-window cues, and invalid ramps", () => {
    if (timelineRoutine.structure.kind !== "timeline")
      throw new Error("Expected timeline");
    const seg = timelineRoutine.structure.segments[0];
    if (!seg) throw new Error("Missing segment");
    expect(
      codes({
        ...timelineRoutine,
        structure: {
          ...timelineRoutine.structure,
          segments: [
            { ...seg, id: "a", startSeconds: 0, endSeconds: 200 },
            { ...seg, id: "b", startSeconds: 150, endSeconds: 300 },
          ],
        },
      }),
    ).toContain("segment_overlap");
    expect(
      codes({
        ...timelineRoutine,
        structure: {
          ...timelineRoutine.structure,
          cues: [{ atSeconds: 350, text: "Too late" }],
        },
      }),
    ).toContain("cue_window");
    expect(
      codes({
        ...timelineRoutine,
        structure: {
          ...timelineRoutine.structure,
          cues: [{ atSeconds: 10 }],
        },
      }),
    ).toContain("empty_cue");
    expect(
      codes({
        ...timelineRoutine,
        structure: {
          ...timelineRoutine.structure,
          segments: [
            {
              ...seg,
              targets: [
                {
                  metric: "fitdata:power",
                  target: {
                    kind: "ramp",
                    basis: "fitdata:ftp",
                    unit: "W",
                    start: 70,
                    end: 85,
                  },
                },
              ],
            },
          ],
        },
      }),
    ).toContain("ramp_unit");
  });
  it("requires a basis or threshold on relative targets", () => {
    expect(
      codes({
        ...routine,
        structure: {
          kind: "steps",
          steps: [
            {
              ...planned,
              targets: [
                {
                  metric: "fitdata:power",
                  target: { kind: "relative", fraction: 0.9 },
                },
              ],
            },
          ],
        },
      }),
    ).toContain("relative_basis");
  });
  it("exposes reusable exercise and set schemas", () => {
    expect(exerciseSchema.parse({ id: "example:row", name: "Row" })).toEqual({
      id: "example:row",
      name: "Row",
    });
    expect(plannedSetSchema.parse(planned)).toEqual(planned);
    expect(performedSetSchema.parse(performed)).toEqual(performed);
    expect(
      performedSetSchema.safeParse({
        ...performed,
        result: {
          kind: "skipped",
          reason: "Equipment unavailable",
          metrics: [],
        },
      }).success,
    ).toBe(false);
  });
  it("checks target ordering without rounding decimal strings", () => {
    const invalid = {
      ...routine,
      structure: {
        kind: "steps",
        steps: [
          {
            ...planned,
            targets: [
              {
                metric: "fitdata:power",
                target: {
                  kind: "range",
                  min: "0.10000000000000001",
                  max: "0.1",
                  unit: "W",
                },
              },
            ],
          },
        ],
      },
    };
    expect(codes(invalid)).toContain("target_range");
  });
  it.each([
    ["fitdata:repetitions", "1.00000000000000001", "1", "integer_metric"],
    ["fitdata:repetitions", -1, "1", "metric_range"],
    ["fitdata:power", 240, "kg", "metric_unit"],
    ["fitdata:power", 9007199254740992, "W", "unsafe_integer"],
  ])("rejects invalid target %s/%s/%s", (metric, value, unit, code) => {
    expect(
      codes({
        ...routine,
        structure: {
          kind: "steps",
          steps: [
            {
              ...planned,
              targets: [{ metric, target: { kind: "exact", value, unit } }],
            },
          ],
        },
      }),
    ).toContain(code);
  });
  it("rejects duplicate step IDs and target metrics", () => {
    expect(
      codes({
        ...routine,
        structure: { kind: "steps", steps: [planned, planned] },
      }),
    ).toContain("duplicate_step");
    expect(codes({ ...workout, steps: [performed, performed] })).toContain(
      "duplicate_step",
    );
    expect(
      codes({
        ...routine,
        structure: {
          kind: "steps",
          steps: [
            { ...planned, targets: [...planned.targets, ...planned.targets] },
          ],
        },
      }),
    ).toContain("duplicate_metric");
  });
  it("checks load meaning for planned and performed work", () => {
    const load = {
      basis: "bodyweight_fraction",
      amount: { value: 0.5, unit: "kg" },
    };
    expect(
      codes({
        ...routine,
        structure: { kind: "steps", steps: [{ ...planned, load }] },
      }),
    ).toContain("load_unit");
    expect(
      codes({
        ...workout,
        steps: [
          {
            ...performed,
            result: {
              kind: "completed",
              metrics: [{ metric: "fitdata:repetitions", value: 8, unit: "1" }],
              load,
            },
          },
        ],
      }),
    ).toContain("load_unit");
    expect(
      codes({
        ...routine,
        structure: {
          kind: "steps",
          steps: [
            {
              ...planned,
              load: {
                basis: "assisted",
                amount: { value: "-0.01", unit: "kg" },
              },
            },
          ],
        },
      }),
    ).toContain("load_negative");
    expect(
      validateFitnessRecord({
        ...routine,
        structure: {
          kind: "steps",
          steps: [
            {
              ...planned,
              load: { ...load, amount: { value: 0.5, unit: "1" } },
            },
          ],
        },
      }).ok,
    ).toBe(true);
  });
  it("requires a routine reference for a linked set and checks movingSeconds", () => {
    const { routine: _routine, ...unplanned } = workout;
    expect(codes(unplanned)).toContain("missing_routine");
    expect(codes({ ...workout, movingSeconds: 1000 })).toContain("moving_time");
  });
  it("supports wearable-style workouts with metrics and no steps", () => {
    const ride = validateFitnessRecord({
      kind: "fitness.workout",
      id: "example:ride-1",
      revision: 1,
      sport: "fitdata:cycling",
      interval: { start: "2026-11-01T08:00:00Z", durationSeconds: 1800 },
      movingSeconds: 1750,
      metrics: [{ metric: "fitdata:power_mean", value: 210, unit: "W" }],
    });
    expect(ride.ok).toBe(true);
  });
  it("reports the limits of single-record reference validation", () => {
    expect(codes(workout)).toContain("references_unchecked");
    expect(codes(routine)).not.toContain("references_unchecked");
    expect(codes(records[3])).toContain("references_unchecked");
  });
  it("checks scheduled timezones", () => {
    expect(
      codes({
        ...routine,
        scheduled: {
          kind: "date",
          date: "2026-11-01",
          timezone: "Nowhere/Invalid",
        },
      }),
    ).toContain("invalid_timezone");
  });
  it("retains unknown metrics and accepts additional rules without replacing canonical rules", () => {
    const input = {
      ...threshold,
      metric: "vendor:score",
      quantity: { value: 5, unit: "1" },
    };
    expect(validateFitnessRecord(input)).toMatchObject({
      ok: true,
      issues: [{ code: "unknown_metric", severity: "warning" }],
    });
    const additionalMetrics = {
      "vendor:score": { units: ["1"], maximum: 4 },
      "fitdata:power": { units: ["kg"] },
    };
    expect(validateFitnessRecord(input, { additionalMetrics }).ok).toBe(false);
    expect(
      validateFitnessRecord(
        { ...threshold, quantity: { value: 240, unit: "kg" } },
        { additionalMetrics },
      ).ok,
    ).toBe(false);
  });
  it("rejects cyclic and deeply nested extensions before schema parsing", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(
      codes({ ...routine, extensions: { "test:cycle": cycle } }),
    ).toContain("cyclic_input");
    let nested: unknown = 1;
    for (let depth = 0; depth < 40; depth++) nested = { nested };
    expect(
      codes({ ...routine, extensions: { "test:depth": nested } }),
    ).toContain("input_limit");
  });
});
