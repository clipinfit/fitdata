import { expect, it } from "vitest";
import { compareDecimal } from "../src/decimal.js";
import { validateDocument } from "../src/index.js";
import { example, findRecord } from "./helpers.js";

it("compares decimal boundaries without binary rounding", () => {
  expect(compareDecimal("9007199254740993", "9007199254740992")).toBe(1);
  expect(compareDecimal("0.10000000000000001", 0.1)).toBe(1);
  expect(compareDecimal("-0.2", "-0.20")).toBe(0);
  expect(compareDecimal(1e-7, "0.0000001")).toBe(0);
});
it("rejects fractional counts even below binary floating-point resolution", () => {
  const d = example("wearables"),
    r = findRecord(d.records, "core.measurement");
  const result = validateDocument({
    ...d,
    records: [
      {
        ...r,
        metric: "fitdata:steps",
        value: { kind: "quantity", value: "1.00000000000000001", unit: "1" },
      },
    ],
  });
  expect(result.issues.map((i) => i.code)).toContain("integer_metric");
});
it("rejects invalid timezones and derivation cycles", () => {
  const d = example("nutrition"),
    r = findRecord(d.records, "nutrition.intake");
  expect(
    validateDocument({
      ...d,
      records: [
        {
          ...r,
          time: { kind: "date", date: "2026-11-01", timezone: "Mars/Base" },
        },
      ],
    }).issues.map((i) => i.code),
  ).toContain("invalid_timezone");
  const w = example("wearables"),
    o = findRecord(w.records, "core.measurement");
  const cyclic = {
    ...o,
    provenance: {
      kind: "derived",
      source: { provider: "demo" },
      algorithm: { id: "demo:identity", version: "1" },
      inputs: [{ id: o.id, revision: o.revision }],
    },
  };
  expect(
    validateDocument({ ...w, records: [cyclic] }).issues.map((i) => i.code),
  ).toContain("derivation_cycle");
});
it("bounds semantic issue reports without accepting invalid data", () => {
  const d = example("wearables"),
    r = findRecord(d.records, "core.series");
  const result = validateDocument({
    ...d,
    records: [
      {
        ...r,
        interval: { ...r.interval, durationSeconds: 1000 },
        timing: { kind: "regular", periodSeconds: 1 },
        samples: Array.from({ length: 600 }, () => [-1]),
      },
    ],
  });
  expect(result.ok).toBe(false);
  expect(result.issues).toHaveLength(501);
  expect(result.issues.at(-1)?.code).toBe("issues_truncated");
});
