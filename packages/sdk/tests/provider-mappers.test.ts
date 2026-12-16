import { describe, expect, it } from "vitest";
import { validateDocument } from "../src/index.js";
import {
  type MappingResult,
  mapGoogleHealthDataPoints,
  mapOuraDailyActivity,
  mapOuraDailyReadiness,
  mapOuraDailySleep,
  mapOuraDailySpo2,
  mapOuraHeartRate,
  mapOuraSleep,
  mapOuraWorkouts,
  mapUltrahumanMetrics,
  mapWithingsActivity,
  mapWithingsMeasureGroups,
  mapWithingsSleep,
  mapWithingsWorkouts,
  withingsDecimal,
} from "../src/mappers/index.js";
import { context } from "./helpers.js";

// All payloads are original synthetic data shaped like the provider APIs.

function records(result: MappingResult) {
  if (result.status === "rejected")
    throw new Error(JSON.stringify(result.report.issues));
  const checked = validateDocument(result.document);
  if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
  return result.document.records as Array<Record<string, unknown>>;
}

const metric = (record: Record<string, unknown>, code: string) =>
  (
    record.metrics as Array<{ metric: string; value: unknown; unit: string }>
  ).find((m) => m.metric === code);

describe("Oura API v2 mapper", () => {
  it("maps a workout without guessing the calorie type", () => {
    const [w] = records(
      mapOuraWorkouts(
        [
          {
            id: "wk-1",
            activity: "Weight Training",
            start_datetime: "2026-11-01T07:30:00+01:00",
            end_datetime: "2026-11-01T08:15:00+01:00",
            calories: 310,
            distance: null,
            label: "Upper body",
            source: "manual",
          },
        ],
        context,
      ),
    );
    expect(w).toMatchObject({
      kind: "fitness.workout",
      sport: "fitdata:strength",
      name: "Upper body",
      interval: { start: "2026-11-01T06:30:00.000Z", durationSeconds: 2700 },
      provenance: { source: { provider: "oura", originalSource: "manual" } },
    });
    expect(w && metric(w, "oura:calories")).toEqual({
      metric: "oura:calories",
      value: 310,
      unit: "kcal",
    });
  });

  it("maps sleep phases to merged stages and keeps nightly vitals on the sleep", () => {
    const [s] = records(
      mapOuraSleep(
        [
          {
            id: "sl-1",
            day: "2026-11-02",
            type: "long_sleep",
            bedtime_start: "2026-11-01T23:00:00+00:00",
            bedtime_end: "2026-11-01T23:30:00+00:00",
            total_sleep_duration: 1500,
            average_hrv: 48,
            lowest_heart_rate: 51,
            average_breath: 14.5,
            sleep_phase_5_min: "422113",
          },
        ],
        context,
      ),
    );
    expect(s?.isNap).toBe(false);
    expect(s?.stages).toEqual([
      { stage: "fitdata:awake", offsetSeconds: 0, durationSeconds: 300 },
      { stage: "fitdata:light", offsetSeconds: 300, durationSeconds: 600 },
      { stage: "fitdata:deep", offsetSeconds: 900, durationSeconds: 600 },
      { stage: "fitdata:rem", offsetSeconds: 1500, durationSeconds: 300 },
    ]);
    expect(s && metric(s, "fitdata:hrv_rmssd")?.value).toBe(48);
    expect(s && metric(s, "fitdata:heart_rate_min")?.value).toBe(51);
  });

  it("turns a deleted sleep into a tombstone with the same ID", () => {
    const live = records(
      mapOuraSleep(
        [
          {
            id: "sl-2",
            type: "long_sleep",
            bedtime_start: "2026-11-01T23:00:00Z",
            bedtime_end: "2026-11-02T06:00:00Z",
          },
        ],
        context,
      ),
    );
    const deleted = records(
      mapOuraSleep(
        [
          {
            id: "sl-2",
            type: "deleted",
            bedtime_start: "2026-11-01T23:00:00Z",
            bedtime_end: "2026-11-02T06:00:00Z",
          },
        ],
        { ...context, revision: 2 },
      ),
    );
    expect(deleted[0]).toMatchObject({
      kind: "core.tombstone",
      id: live[0]?.id,
      revision: 2,
      targetKind: "health.sleep",
    });
  });

  it("maps daily documents to day summaries with provider scores namespaced", () => {
    const [activity] = records(
      mapOuraDailyActivity(
        [
          {
            day: "2026-11-01",
            score: 82,
            steps: 9120,
            active_calories: 480,
            total_calories: 2510,
            equivalent_walking_distance: 7600,
            high_activity_time: 900,
          },
        ],
        context,
      ),
    );
    expect(activity).toMatchObject({
      kind: "core.summary",
      scope: { kind: "day" },
      time: { kind: "date", date: "2026-11-01" },
    });
    expect(activity && metric(activity, "fitdata:energy_active")?.value).toBe(
      480,
    );
    expect(activity && metric(activity, "fitdata:distance")).toBeUndefined();

    const [readiness] = records(
      mapOuraDailyReadiness(
        [{ day: "2026-11-01", score: 77, temperature_deviation: -0.21 }],
        context,
      ),
    );
    expect(readiness && metric(readiness, "oura:readiness_score")?.value).toBe(
      77,
    );
    expect(
      readiness && metric(readiness, "fitdata:skin_temperature_deviation"),
    ).toEqual({
      metric: "fitdata:skin_temperature_deviation",
      value: -0.21,
      unit: "K",
    });

    const [spo2] = records(
      mapOuraDailySpo2(
        [
          {
            day: "2026-11-01",
            spo2_percentage: { average: 96.4 },
            breathing_disturbance_index: 2,
          },
        ],
        context,
      ),
    );
    expect(spo2?.rollups).toEqual([
      { metric: "fitdata:oxygen_saturation", unit: "%", mean: 96.4 },
    ]);

    const sleepScore = mapOuraDailySleep(
      [{ day: "2026-11-01", score: null }],
      context,
    );
    expect(sleepScore.status).toBe("complete");
    if (sleepScore.status !== "rejected")
      expect(sleepScore.document.records).toEqual([]);
  });

  it("maps heart rate samples with stable IDs", () => {
    const input = [
      { bpm: 61, source: "rest", timestamp: "2026-11-01T03:00:00Z" },
    ];
    const a = records(mapOuraHeartRate(input, context));
    const b = records(
      mapOuraHeartRate(input, {
        ...context,
        importedAt: "2026-11-05T10:00:00Z",
      }),
    );
    expect(a[0]?.id).toBe(b[0]?.id);
    expect(a[0]).toMatchObject({
      metric: "fitdata:heart_rate",
      value: { value: 61 },
    });
  });
});

describe("Ultrahuman Partnership API mapper", () => {
  it("maps sleep, sample series, and daily values", () => {
    const out = records(
      mapUltrahumanMetrics(
        [
          {
            date: "2026-11-01",
            type: "sleep",
            object: {
              bedtime_start: 1793574000,
              bedtime_end: 1793599200,
              total_sleep: { value: 23400 },
              sleep_graph: {
                data: [
                  { type: "light", start: 1793574000, end: 1793575800 },
                  { type: "light", start: 1793575800, end: 1793577600 },
                  { type: "deep", start: 1793577600, end: 1793581200 },
                ],
              },
            },
          },
          {
            date: "2026-11-01",
            type: "hr",
            object: {
              values: [
                { value: 58, timestamp: 1793577600 },
                { value: 55, timestamp: 1793574000 },
                { value: 55, timestamp: 1793574000 },
              ],
            },
          },
          { date: "2026-11-01", type: "recovery_index", object: { value: 74 } },
          { date: "2026-11-01", type: "night_rhr", object: { avg: 52 } },
        ],
        context,
      ),
    );
    const [sleep, hr, recovery, rhr] = out;
    expect(sleep?.stages).toEqual([
      { stage: "fitdata:light", offsetSeconds: 0, durationSeconds: 3600 },
      { stage: "fitdata:deep", offsetSeconds: 3600, durationSeconds: 3600 },
    ]);
    expect(hr).toMatchObject({
      kind: "core.series",
      channels: [{ metric: "fitdata:heart_rate", unit: "/min" }],
      timing: { kind: "irregular", offsetsSeconds: [0, 3600] },
      samples: [[55], [58]],
    });
    expect(
      recovery && metric(recovery, "ultrahuman:recovery_index")?.value,
    ).toBe(74);
    expect(rhr && metric(rhr, "fitdata:heart_rate_resting")?.value).toBe(52);
  });

  it("reports an unknown metric type without failing the batch", () => {
    const result = mapUltrahumanMetrics(
      [{ date: "2026-11-01", type: "future_metric", object: {} }],
      context,
    );
    expect(result.status).toBe("complete");
    expect(result.report.issues[0]?.code).toBe("unsupported_metric_type");
  });
});

describe("Google Health API v4 mapper", () => {
  const dataSource = {
    application: {
      packageName: "com.example.tracker",
      name: "Example Tracker",
    },
    device: { model: "Example Watch", manufacturer: "Example", type: "WATCH" },
  };

  it("maps exercise and sleep data points", () => {
    const [exercise, sleep] = records(
      mapGoogleHealthDataPoints(
        [
          {
            dataType: "exercise",
            dataPoint: {
              id: "ex-1",
              interval: {
                startTime: "2026-11-01T07:00:00Z",
                endTime: "2026-11-01T07:40:00Z",
              },
              dataSource,
              exercise: {
                exerciseType: "RUNNING",
                metricsSummary: {
                  distanceMeters: 7200,
                  activeCalories: 480,
                  calories: 560,
                },
              },
            },
          },
          {
            dataType: "sleep",
            dataPoint: {
              id: "sl-1",
              interval: {
                startTime: "2026-11-01T23:00:00Z",
                endTime: "2026-11-02T00:00:00Z",
              },
              sleep: {
                metadata: { nap: false },
                summary: { minutesAsleep: 55 },
                stages: [
                  {
                    stage: "LIGHT",
                    interval: {
                      startTime: "2026-11-01T23:00:00Z",
                      endTime: "2026-11-01T23:30:00Z",
                    },
                  },
                  {
                    stage: "REM",
                    interval: {
                      startTime: "2026-11-01T23:30:00Z",
                      endTime: "2026-11-02T00:00:00Z",
                    },
                  },
                ],
              },
            },
          },
        ],
        context,
      ),
    );
    expect(exercise).toMatchObject({
      kind: "fitness.workout",
      sport: "fitdata:running",
      provenance: {
        source: {
          provider: "google-health",
          originalSource: "Example Tracker",
          device: {
            manufacturer: "Example",
            model: "Example Watch",
            deviceType: "watch",
          },
        },
      },
    });
    expect(exercise && metric(exercise, "fitdata:energy_active")?.value).toBe(
      480,
    );
    expect(exercise && metric(exercise, "fitdata:energy_total")?.value).toBe(
      560,
    );
    expect(sleep).toMatchObject({ kind: "health.sleep", isNap: false });
    expect(sleep?.stages).toHaveLength(2);
  });

  it("keeps the interval of interval data points and the delta meaning of skin temperature", () => {
    const [steps, temp] = records(
      mapGoogleHealthDataPoints(
        [
          {
            dataType: "steps",
            dataPoint: {
              id: "st-1",
              interval: {
                startTime: "2026-11-01T08:00:00Z",
                endTime: "2026-11-01T08:15:00Z",
              },
              steps: { count: 1200 },
            },
          },
          {
            dataType: "skin-temperature",
            dataPoint: {
              id: "tp-1",
              instantTime: "2026-11-02T04:00:00Z",
              skinTemperature: { deltaCelsius: 0.4 },
            },
          },
        ],
        context,
      ),
    );
    expect(steps?.time).toEqual({
      kind: "interval",
      start: "2026-11-01T08:00:00.000Z",
      durationSeconds: 900,
    });
    expect(temp).toMatchObject({
      metric: "fitdata:skin_temperature_deviation",
      value: { kind: "quantity", value: 0.4, unit: "K" },
    });
  });
});

describe("Withings API mapper", () => {
  it("decodes measure values exactly", () => {
    expect(withingsDecimal(72300, -3)).toBe("72.3");
    expect(withingsDecimal(5, -3)).toBe("0.005");
    expect(withingsDecimal(-21, -2)).toBe("-0.21");
    expect(withingsDecimal(12, 2)).toBe("1200");
    expect(withingsDecimal(0, -2)).toBe("0");
  });

  it("maps measure groups by reviewed type and skips objectives", () => {
    const result = mapWithingsMeasureGroups(
      [
        {
          grpid: 101,
          date: 1793520000,
          category: 1,
          deviceid: "scale-1",
          measures: [
            { value: 72300, type: 1, unit: -3 },
            { value: 312, type: 88, unit: -2 },
            { value: 74, type: 91, unit: -1 },
            { value: 41, type: 155, unit: 0 },
            { value: 215, type: 12, unit: -1 },
          ],
        },
        {
          grpid: 102,
          date: 1793520000,
          category: 2,
          measures: [{ value: 70, type: 1, unit: 0 }],
        },
      ],
      context,
    );
    const out = records(result);
    expect(
      out.map((r) => [r.metric, (r.value as { value: unknown }).value]),
    ).toEqual([
      ["fitdata:body_mass", "72.3"],
      ["fitdata:bone_mass", "3.12"],
      ["fitdata:pulse_wave_velocity", "7.4"],
      ["withings:cardiovascular_age", "41"],
    ]);
    const codes = result.report.issues.map((i) => i.code);
    expect(codes).toContain("unsupported_measure_type");
    expect(codes).toContain("skipped_objective");
  });

  it("maps workouts with active energy and net elevation", () => {
    const [w] = records(
      mapWithingsWorkouts(
        [
          {
            id: 9001,
            category: 28,
            startdate: 1793520000,
            enddate: 1793523600,
            data: { calories: 180, elevation: -12, hr_average: 96 },
          },
          {
            id: 9002,
            category: 128,
            startdate: 1793520000,
            enddate: 1793523600,
          },
        ],
        context,
      ),
    );
    expect(w?.sport).toBe("fitdata:yoga");
    expect(w && metric(w, "fitdata:energy_active")?.value).toBe(180);
    expect(w && metric(w, "withings:elevation")?.value).toBe(-12);
    const other = records(
      mapWithingsWorkouts(
        [
          {
            id: 9003,
            category: 15,
            startdate: 1793520000,
            enddate: 1793523600,
          },
        ],
        context,
      ),
    );
    expect(other[0]?.sport).toBe("withings:category_15");
  });

  it("maps sleep with segments, ratio efficiency, and unstaged sleep", () => {
    const result = mapWithingsSleep(
      [
        {
          summary: {
            id: 77,
            startdate: 1793574000,
            enddate: 1793581200,
            data: { sleep_efficiency: 0.91, sleep_score: 80 },
          },
          segments: [
            { startdate: 1793574000, enddate: 1793577600, state: 1 },
            { startdate: 1793577600, enddate: 1793579400, state: 4 },
            { startdate: 1793579400, enddate: 1793581200, state: 9 },
          ],
        },
      ],
      context,
    );
    const [s] = records(result);
    expect(s && metric(s, "fitdata:sleep_efficiency")?.value).toBeCloseTo(91);
    expect(s && metric(s, "withings:sleep_score")?.value).toBe(80);
    expect(s?.stages).toEqual([
      { stage: "fitdata:light", offsetSeconds: 0, durationSeconds: 3600 },
      {
        stage: "fitdata:asleep_unspecified",
        offsetSeconds: 3600,
        durationSeconds: 1800,
      },
    ]);
    expect(result.report.issues.map((i) => i.code)).toContain(
      "unsupported_sleep_state",
    );
  });

  it("flags activity days relayed from another platform", () => {
    const result = mapWithingsActivity(
      [
        {
          date: "2026-11-01",
          brand: 18,
          steps: 8000,
          calories: 300,
          totalcalories: 2200,
        },
      ],
      context,
    );
    const [day] = records(result);
    expect(day?.provenance).toMatchObject({
      source: { provider: "withings", originalSource: "withings:external" },
    });
    expect(result.report.issues.map((i) => i.code)).toContain("relayed_source");
  });
});
