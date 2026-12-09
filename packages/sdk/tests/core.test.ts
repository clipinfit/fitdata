import { describe, expect, it } from "vitest";
import { currentRecords, validateDocument } from "../src/index.js";
import { example, findRecord, load } from "./helpers.js";

const examples = [
  "fitness",
  "nutrition",
  "wearables",
  "history",
  "lab-result",
  "external-reference",
  "domains/health/complete-report",
];
function codes(input: unknown) {
  return validateDocument(input).issues.map((i) => i.code);
}
describe("original draft examples", () => {
  it.each(examples)("validates %s", (name) => {
    expect(validateDocument(load(`examples/${name}.json`))).toMatchObject({
      ok: true,
    });
  });
  it("retains decimal digits, offsets, and unknown extensions", () => {
    const document = example("wearables");
    expect(findRecord(document.records, "core.measurement").value).toEqual({
      kind: "quantity",
      value: "72.4500",
      unit: "kg",
    });
    expect(findRecord(document.records, "health.sleep").interval.start).toBe(
      "2026-10-25T01:30:00+02:00",
    );
    expect(
      findRecord(document.records, "core.measurement").extensions,
    ).toHaveProperty("vendor:future");
  });
  it("keeps a logged food snapshot after a catalogue update", () => {
    const document = example("nutrition");
    const current = currentRecords(document);
    const foods = current.filter((r) => r.kind === "nutrition.food");
    expect(foods.map((f) => f.version)).toEqual(["label-1", "label-2"]);
    const intake = findRecord(current, "nutrition.intake");
    expect(intake.intake.kind).toBe("food");
    if (intake.intake.kind === "food")
      expect(intake.intake.snapshot.version).toBe("label-1");
  });
  it("does not resurrect older revisions arriving after a deletion", () => {
    const document = example("history");
    expect(currentRecords(document)).toEqual([]);
    expect(
      currentRecords({ ...document, records: [...document.records].reverse() }),
    ).toEqual([]);
  });
  it("retains lab inequalities and date precision", () => {
    const result = findRecord(
      example("lab-result").records,
      "health.lab_result",
    );
    expect(result.collected).toEqual({ kind: "date", date: "2026-10-29" });
    expect(result.value).toMatchObject({ comparator: "<", value: "0.2" });
  });
});

describe("optional ownership and document profiles", () => {
  it("accepts minimal documents and entities without subject, producer, recordedAt, or provenance", () => {
    const minimal = {
      format: "fitdata",
      version: "0.1.0-beta.1",
      references: "closed",
      records: [
        {
          kind: "core.measurement",
          id: "example:weight-1",
          revision: 1,
          metric: "fitdata:body_mass",
          time: { kind: "instant", at: "2026-11-01T07:00:00Z" },
          value: { kind: "quantity", value: "72.4", unit: "kg" },
        },
      ],
    };
    expect(validateDocument(minimal).ok).toBe(true);
  });
  it("enforces subject, producer, recordedAt, and provenance when profiles require them", () => {
    const minimal = {
      format: "fitdata",
      version: "0.1.0-beta.1",
      profiles: ["fitdata:profile.multi_subject", "fitdata:profile.audit"],
      references: "closed",
      records: [
        {
          kind: "core.measurement",
          id: "example:weight-1",
          revision: 1,
          metric: "fitdata:body_mass",
          time: { kind: "instant", at: "2026-11-01T07:00:00Z" },
          value: { kind: "quantity", value: "72.4", unit: "kg" },
        },
      ],
    };
    const found = codes(minimal);
    expect(found).toContain("missing_producer");
    expect(found).toContain("missing_subject");
    expect(found).toContain("missing_recorded_at");
    expect(found).toContain("missing_provenance");

    // Document-level subject satisfies multi_subject for revisioned records.
    const withDocSubject = {
      ...minimal,
      profiles: ["fitdata:profile.multi_subject"],
      subject: "example:athlete",
    };
    expect(validateDocument(withDocSubject).ok).toBe(true);
  });
});

describe("boundary and semantic failures", () => {
  it("rejects a live record without id", () => {
    const document = example("wearables");
    const source = findRecord(document.records, "core.measurement");
    const { id: _id, ...record } = source;
    expect(validateDocument({ ...document, records: [record] }).ok).toBe(false);
  });
  it("requires units and rejects contradictory value variants", () => {
    const document = example("wearables");
    const r = findRecord(document.records, "core.measurement");
    for (const value of [
      { kind: "quantity", value: 5 },
      { kind: "quantity", value: 5, unit: "kg", code: "demo:category" },
    ])
      expect(
        validateDocument({ ...document, records: [{ ...r, value }] }).ok,
      ).toBe(false);
  });
  it("requires algorithm identity and inputs for derivations", () => {
    const document = example("wearables");
    const r = findRecord(document.records, "core.measurement");
    expect(
      validateDocument({
        ...document,
        records: [
          {
            ...r,
            provenance: { kind: "derived", source: { provider: "demo" } },
          },
        ],
      }).ok,
    ).toBe(false);
  });
  it("checks known metric units and unknown namespaces", () => {
    const d = example("wearables");
    const r = findRecord(d.records, "core.measurement");
    expect(
      codes({
        ...d,
        records: [{ ...r, value: { kind: "quantity", value: 1, unit: "mL" } }],
      }),
    ).toContain("metric_unit");
    const unknown = validateDocument({
      ...d,
      records: [{ ...r, metric: "new-vendor:metric" }],
    });
    expect(unknown.ok).toBe(true);
    expect(unknown.issues).toContainEqual(
      expect.objectContaining({ code: "unknown_metric", severity: "warning" }),
    );
  });
  it("rejects unsafe integer quantities but preserves decimal string integers", () => {
    const d = example("wearables");
    const r = findRecord(d.records, "core.measurement");
    expect(
      codes({
        ...d,
        records: [
          {
            ...r,
            value: { kind: "quantity", value: 9007199254740992, unit: "kg" },
          },
        ],
      }),
    ).toContain("unsafe_integer");
    expect(
      validateDocument({
        ...d,
        records: [
          {
            ...r,
            value: { kind: "quantity", value: "9007199254740992", unit: "kg" },
          },
        ],
      }).ok,
    ).toBe(true);
  });
  it("rejects negative duration by construction", () => {
    const d = example("wearables");
    const r = findRecord(d.records, "core.series");
    expect(
      validateDocument({
        ...d,
        records: [{ ...r, interval: { ...r.interval, durationSeconds: -1 } }],
      }).ok,
    ).toBe(false);
  });
  it.each([
    [{ kind: "irregular", offsetsSeconds: [0] }, [[90], [100]], "series_count"],
    [
      { kind: "irregular", offsetsSeconds: [0, 0] },
      [[90], [100]],
      "series_order",
    ],
    [
      { kind: "irregular", offsetsSeconds: [0, 31] },
      [[90], [100]],
      "series_window",
    ],
    [{ kind: "regular", periodSeconds: 10 }, [[90, 1], [100]], "series_width"],
  ])("rejects invalid sampled data %#", (timing, samples, code) => {
    const d = example("wearables");
    const r = findRecord(d.records, "core.series");
    expect(codes({ ...d, records: [{ ...r, timing, samples }] })).toContain(
      code,
    );
  });
  it("rejects overlapping sleep stages but permits missing intervals", () => {
    const d = example("wearables");
    const r = findRecord(d.records, "health.sleep");
    expect(validateDocument({ ...d, records: [r] }).ok).toBe(true);
    expect(
      codes({
        ...d,
        records: [
          {
            ...r,
            stages: [
              {
                stage: "fitdata:light",
                offsetSeconds: 0,
                durationSeconds: 200,
              },
              {
                stage: "fitdata:deep",
                offsetSeconds: 100,
                durationSeconds: 200,
              },
            ],
          },
        ],
      }),
    ).toContain("sleep_overlap");
  });
  it("rejects reversed ranges and mismatched threshold metrics", () => {
    const d = example("fitness");
    const routine = findRecord(d.records, "fitness.routine");
    if (routine.structure.kind !== "steps")
      throw new Error("Expected step routine");
    const [step] = routine.structure.steps;
    if (!step) throw new Error("Missing step");
    expect(
      codes({
        ...d,
        records: [
          {
            ...routine,
            structure: {
              kind: "steps",
              steps: [
                {
                  ...step,
                  targets: [
                    {
                      metric: "fitdata:repetitions",
                      target: { kind: "range", min: 10, max: 8, unit: "1" },
                    },
                  ],
                },
              ],
            },
          },
        ],
      }),
    ).toContain("target_range");
    const threshold = findRecord(d.records, "fitness.threshold");
    expect(
      codes({
        ...d,
        records: [
          threshold,
          {
            ...routine,
            structure: {
              kind: "steps",
              steps: [
                {
                  ...step,
                  targets: [
                    {
                      metric: "fitdata:heart_rate",
                      target: {
                        kind: "relative",
                        fraction: 0.9,
                        threshold: { id: threshold.id, revision: 1 },
                      },
                    },
                  ],
                },
              ],
            },
          },
        ],
      }),
    ).toContain("threshold_metric");
  });
  it("requires the declared routine version and step", () => {
    const d = example("fitness");
    const workout = findRecord(d.records, "fitness.workout");
    expect(codes({ ...d, records: [workout] })).toContain("missing_reference");
    const routine = findRecord(d.records, "fitness.routine");
    if (routine.structure.kind !== "steps")
      throw new Error("Expected step routine");
    expect(
      codes({
        ...d,
        records: [
          {
            ...routine,
            structure: {
              kind: "steps",
              steps: routine.structure.steps.slice(1),
            },
          },
          workout,
        ],
      }),
    ).toContain("missing_planned_step");
  });
  it("rejects duplicate revisions and identity changes", () => {
    const d = example("wearables");
    const r = findRecord(d.records, "core.measurement");
    expect(codes({ ...d, records: [r, r] })).toContain("duplicate_revision");
    expect(
      codes({
        ...d,
        records: [r, { ...r, revision: 2, subject: "different:subject" }],
      }),
    ).toContain("identity_changed");
  });
  it("requires explicitly declared external references", () => {
    const d = example("external-reference");
    expect(codes({ ...d, externalReferences: [] })).toContain(
      "missing_reference",
    );
    expect(codes({ ...d, references: "closed" })).toContain(
      "external_in_closed",
    );
  });
  it("rejects containment cycles and cross-subject links", () => {
    const d = example("wearables");
    const r = findRecord(d.records, "core.measurement");
    const a = {
      ...r,
      id: "demo:a",
      links: [{ relation: "part_of", target: { id: "demo:b", revision: 1 } }],
    };
    const b = {
      ...r,
      id: "demo:b",
      links: [{ relation: "part_of", target: { id: "demo:a", revision: 1 } }],
    };
    expect(codes({ ...d, records: [a, b] })).toContain("containment_cycle");
    expect(
      codes({ ...d, records: [a, { ...b, subject: "demo:another" }] }),
    ).toContain("reference_subject");
  });
  it("keeps personal payload out of tombstones", () => {
    const d = example("history");
    const t = findRecord(d.records, "core.tombstone");
    expect(
      validateDocument({ ...d, records: [{ ...t, subject: "demo:athlete" }] })
        .ok,
    ).toBe(false);
  });
});
