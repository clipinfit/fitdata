import { expect, it } from "vitest";
import { validateHealthRecord } from "../src/index.js";

it("validates health.status periods including menstrual cycles and injuries", () => {
  const cycle = validateHealthRecord({
    kind: "health.status",
    id: "example:cycle-1",
    revision: 1,
    statusType: "fitdata:menstrual_phase",
    start: { kind: "date", date: "2026-11-01" },
    end: { kind: "date", date: "2026-11-05" },
    certainty: "observed",
    phase: "fitdata:menstrual",
    cycleDay: 1,
    cycleLengthDays: 28,
    periodLengthDays: 5,
    fertileWindowStartDay: 11,
    fertileWindowLengthDays: 6,
  });
  expect(cycle.ok).toBe(true);

  const badDates = validateHealthRecord({
    kind: "health.status",
    id: "example:injury-bad",
    revision: 1,
    statusType: "fitdata:injury",
    start: { kind: "date", date: "2026-11-10" },
    end: { kind: "date", date: "2026-11-01" },
  });
  expect(badDates.ok).toBe(false);
  if (!badDates.ok)
    expect(badDates.issues.some((i) => i.code === "status_bounds")).toBe(true);
});

it("validates health.checkin for readiness surveys and gut symptoms", () => {
  const readiness = validateHealthRecord({
    kind: "health.checkin",
    id: "example:readiness-1",
    revision: 1,
    category: "fitdata:readiness",
    time: { kind: "date", date: "2026-11-01", timezone: "Europe/Madrid" },
    instrument: { id: "clipin:readiness_v1", version: "1" },
    responses: [
      {
        item: "fitdata:sleep_quality",
        value: {
          kind: "scale",
          value: 4,
          min: 1,
          max: 5,
          higherIsBetter: true,
        },
      },
      {
        item: "fitdata:soreness",
        value: {
          kind: "scale",
          value: 2,
          min: 1,
          max: 5,
          higherIsBetter: false,
        },
      },
    ],
    score: {
      value: 3.5,
      min: 1,
      max: 5,
      answeredCount: 2,
      method: { id: "clipin:readiness_mean", version: "1" },
    },
  });
  expect(readiness.ok).toBe(true);

  const outOfRange = validateHealthRecord({
    kind: "health.checkin",
    id: "example:readiness-bad",
    revision: 1,
    category: "fitdata:readiness",
    time: { kind: "date", date: "2026-11-01" },
    responses: [
      {
        item: "fitdata:mood",
        value: { kind: "scale", value: 6, min: 1, max: 5 },
      },
    ],
  });
  expect(outOfRange.ok).toBe(false);
  if (!outOfRange.ok)
    expect(outOfRange.issues.some((i) => i.code === "scale_range")).toBe(true);
});

it("validates health.sleep stage ordering and metrics", () => {
  const night = {
    kind: "health.sleep",
    id: "example:sleep-1",
    revision: 1,
    interval: { start: "2026-11-01T23:00:00Z", durationSeconds: 28_800 },
    stages: [
      { stage: "fitdata:light", offsetSeconds: 0, durationSeconds: 3600 },
      { stage: "fitdata:deep", offsetSeconds: 3600, durationSeconds: 1800 },
    ],
    metrics: [{ metric: "fitdata:sleep_duration", value: 480, unit: "min" }],
  };
  expect(validateHealthRecord(night).ok).toBe(true);

  const overlapping = validateHealthRecord({
    ...night,
    stages: [
      { stage: "fitdata:light", offsetSeconds: 0, durationSeconds: 3600 },
      { stage: "fitdata:deep", offsetSeconds: 1800, durationSeconds: 1800 },
    ],
  });
  expect(overlapping.ok).toBe(false);
  if (!overlapping.ok)
    expect(overlapping.issues.some((i) => i.code === "sleep_overlap")).toBe(
      true,
    );
});
