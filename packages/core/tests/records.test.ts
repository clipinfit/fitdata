import { expect, it } from "vitest";
import {
  convertQuantity,
  measurementMetrics,
  validateCoreRecord,
} from "../src/index.js";

it("validates multi-stat rollups and rejects empty or inverted rollups", () => {
  const valid = validateCoreRecord({
    kind: "core.summary",
    id: "example:hr-rollup-1",
    revision: 1,
    scope: { kind: "interval" },
    time: {
      kind: "interval",
      start: "2026-11-01T08:00:00Z",
      durationSeconds: 900,
    },
    rollups: [
      {
        metric: "fitdata:heart_rate",
        unit: "/min",
        mean: 142.5,
        min: 120,
        max: 168,
        last: 155,
        lastAt: "2026-11-01T08:14:55Z",
        count: 900,
        weighting: "samples",
      },
    ],
    provenance: {
      kind: "sensor",
      source: {
        provider: "garmin",
        device: {
          manufacturer: "Garmin",
          model: "Forerunner 965",
          softwareVersion: "20.26",
          deviceType: "watch",
        },
      },
    },
  });
  expect(valid.ok).toBe(true);

  const inverted = validateCoreRecord({
    kind: "core.summary",
    id: "example:hr-rollup-bad",
    revision: 1,
    scope: { kind: "interval" },
    time: {
      kind: "interval",
      start: "2026-11-01T08:00:00Z",
      durationSeconds: 900,
    },
    rollups: [
      {
        metric: "fitdata:heart_rate",
        unit: "/min",
        min: 170,
        max: 120,
      },
    ],
  });
  expect(inverted.ok).toBe(false);
  if (!inverted.ok)
    expect(inverted.issues.some((i) => i.code === "rollup_bounds")).toBe(true);

  const empty = validateCoreRecord({
    kind: "core.summary",
    id: "example:hr-rollup-empty",
    revision: 1,
    scope: { kind: "interval" },
    time: {
      kind: "interval",
      start: "2026-11-01T08:00:00Z",
      durationSeconds: 900,
    },
    rollups: [{ metric: "fitdata:heart_rate", unit: "/min" }],
  });
  expect(empty.ok).toBe(false);
  if (!empty.ok)
    expect(empty.issues.some((i) => i.code === "empty_rollup")).toBe(true);
});

it("supports expanded metrics, units, media attachments, and tombstones with targetKind", () => {
  expect(Object.keys(measurementMetrics).length).toBeGreaterThanOrEqual(80);
  const speed = convertQuantity({ value: 36, from: "km/h", to: "m/s" });
  expect(speed.ok).toBe(true);
  if (speed.ok) expect(speed.value.value).toBeCloseTo(10, 6);

  const pressure = convertQuantity({ value: 120, from: "mm[Hg]", to: "kPa" });
  expect(pressure.ok).toBe(true);

  const withMedia = validateCoreRecord({
    kind: "core.measurement",
    id: "example:bicep-left",
    revision: 1,
    metric: "fitdata:bicep_circumference",
    laterality: "left",
    time: { kind: "instant", at: "2026-11-01T09:00:00Z" },
    value: { kind: "quantity", value: 36.5, unit: "cm" },
    media: [
      {
        url: "https://example.invalid/photos/arm.jpg",
        kind: "photo",
        mimeType: "image/jpeg",
        label: "Progress check",
      },
    ],
    tags: ["anthropometry"],
  });
  expect(withMedia.ok).toBe(true);

  const tombstone = validateCoreRecord({
    kind: "core.tombstone",
    id: "example:bicep-left",
    revision: 2,
    targetKind: "core.measurement",
    recordedAt: "2026-11-02T09:00:00Z",
  });
  expect(tombstone.ok).toBe(true);
});
