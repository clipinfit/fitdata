import { expect, it } from "vitest";
import {
  compareDecimal,
  qualifiedQuantitySchema,
  recordEnvelopeSchema,
  timeSchema,
  validateCoreRecord,
  versionedEnvelopeSchema,
} from "../src/index.js";

it("preserves a below-detection value without changing it to zero", () => {
  expect(
    qualifiedQuantitySchema.parse({
      comparator: "<",
      value: "0.00000000000000001",
      unit: "mg/L",
    }),
  ).toEqual({ comparator: "<", value: "0.00000000000000001", unit: "mg/L" });
});
it("orders large decimals without number coercion", () => {
  expect(compareDecimal("9007199254740993", "9007199254740992")).toBe(1);
});
it("keeps a calendar date separate from an absolute instant", () => {
  expect(
    timeSchema.safeParse({ kind: "date", date: "2026-11-01" }).success,
  ).toBe(true);
  expect(
    timeSchema.safeParse({ kind: "instant", at: "2026-11-01T12:00:00" })
      .success,
  ).toBe(false);
});
it("allows standalone envelopes without subject, recordedAt, or provenance", () => {
  expect(
    recordEnvelopeSchema.safeParse({ id: "example:1", revision: 1 }).success,
  ).toBe(true);
  expect(
    versionedEnvelopeSchema.safeParse({ id: "example:item", version: "1" })
      .success,
  ).toBe(true);
});
it("validates standalone core measurement and summary records", () => {
  const measurement = validateCoreRecord({
    kind: "core.measurement",
    id: "example:weight-1",
    revision: 1,
    metric: "fitdata:body_mass",
    time: { kind: "instant", at: "2026-11-01T08:00:00Z" },
    value: { kind: "quantity", value: "72.4", unit: "kg" },
  });
  expect(measurement.ok).toBe(true);

  const summary = validateCoreRecord({
    kind: "core.summary",
    id: "example:day-1",
    revision: 1,
    scope: { kind: "day" },
    time: { kind: "date", date: "2026-11-01" },
    metrics: [{ metric: "fitdata:steps", value: 9200, unit: "1" }],
  });
  expect(summary.ok).toBe(true);

  const badSummary = validateCoreRecord({
    kind: "core.summary",
    id: "example:day-bad",
    revision: 1,
    scope: { kind: "day" },
    time: { kind: "instant", at: "2026-11-01T08:00:00Z" },
    metrics: [{ metric: "fitdata:steps", value: 9200, unit: "1" }],
  });
  expect(badSummary.ok).toBe(false);
});
