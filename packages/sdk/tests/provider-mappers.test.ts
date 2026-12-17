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

  it("accepts a sleep with a null type", () => {
    const [s] = records(
      mapOuraSleep(
        [
          {
            id: "sl-null",
            day: "2026-11-02",
            type: null,
            bedtime_start: "2026-11-01T23:00:00+00:00",
            bedtime_end: "2026-11-02T06:00:00+00:00",
            total_sleep_duration: 23400,
          },
        ],
        context,
      ),
    );
    expect(s?.kind).toBe("health.sleep");
    expect(s?.isNap).toBeUndefined();
  });

  it("skips periods the user rejected as falsely detected sleep", () => {
    const result = mapOuraSleep(
      [
        {
          id: "sl-rest",
          day: "2026-11-02",
          type: "rest",
          bedtime_start: "2026-11-01T15:00:00+00:00",
          bedtime_end: "2026-11-01T15:40:00+00:00",
        },
      ],
      { ...context, mode: "partial" },
    );
    expect(result.report.issues[0]?.code).toBe("skipped_rejected_sleep");
    if (result.status !== "rejected")
      expect(result.document.records).toHaveLength(0);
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
            type: "Sleep",
            object: {
              bedtime_start: 1793574000,
              bedtime_end: 1793599200,
              quick_metrics: [
                { type: "time_in_bed", value: 25200 },
                { type: "total_sleep", value: 23400 },
                { type: "sleep_efic", value: 93 },
              ],
              sleep_stages: [
                { type: "deep_sleep", stage_time: 3600 },
                { type: "light_sleep", stage_time: 14400 },
                { type: "rem_sleep", stage_time: 5400 },
                { type: "awake", stage_time: 1800 },
              ],
              sleep_graph: {
                data: [
                  { type: "light_sleep", start: 1793574000, end: 1793575800 },
                  { type: "light_sleep", start: 1793575800, end: 1793577600 },
                  { type: "deep_sleep", start: 1793577600, end: 1793581200 },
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
    expect(sleep && metric(sleep, "fitdata:sleep_duration")?.value).toBe(23400);
    expect(sleep && metric(sleep, "fitdata:sleep_time_in_bed")?.value).toBe(
      25200,
    );
    expect(sleep && metric(sleep, "fitdata:sleep_efficiency")?.value).toBe(93);
    expect(sleep && metric(sleep, "fitdata:sleep_deep_duration")?.value).toBe(
      3600,
    );
    expect(sleep && metric(sleep, "fitdata:sleep_awake_duration")?.value).toBe(
      1800,
    );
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

  it("does not attribute CGM glucose readings to the ring", () => {
    const [glucose] = records(
      mapUltrahumanMetrics(
        [
          {
            date: "2026-11-01",
            type: "glucose",
            object: { values: [{ value: 96, timestamp: 1793574000 }] },
          },
        ],
        context,
      ),
    );
    expect(glucose?.provenance).toMatchObject({
      source: { provider: "ultrahuman" },
    });
    expect(glucose?.provenance).not.toHaveProperty("source.device");
  });

  it("reports an out-of-range sample time without failing the batch", () => {
    const result = mapUltrahumanMetrics(
      [
        {
          date: "2026-11-01",
          type: "hr",
          object: { values: [{ value: 60, timestamp: 9007199254740991 }] },
        },
        {
          date: "2026-11-01",
          type: "hr",
          object: { values: [{ value: 61, timestamp: 1793574000 }] },
        },
      ],
      { ...context, mode: "partial" },
    );
    expect(result.status).not.toBe("rejected");
    expect(result.report.issues[0]?.code).toBe("no_mapped_values");
    if (result.status !== "rejected")
      expect(result.document.records).toHaveLength(1);
  });
});

describe("Google Health API v4 mapper", () => {
  const dataSource = {
    application: { packageName: "com.example.tracker" },
    device: {
      displayName: "Example Watch",
      manufacturer: "Example",
      formFactor: "WATCH",
    },
  };
  const sampleTime = (physicalTime: string) => ({
    physicalTime,
    utcOffset: "3600s",
  });
  const interval = (startTime: string, endTime: string) => ({
    startTime,
    endTime,
    startUtcOffset: "3600s",
    endUtcOffset: "3600s",
  });

  it("maps exercise and sleep sessions in the v4 shape", () => {
    const [exercise, sleep] = records(
      mapGoogleHealthDataPoints(
        [
          {
            dataType: "exercise",
            dataPoint: {
              name: "users/me/dataTypes/exercise/dataPoints/ex-1",
              dataSource,
              exercise: {
                exerciseType: "RUNNING",
                displayName: "Morning run",
                interval: interval(
                  "2026-11-01T07:00:00Z",
                  "2026-11-01T07:40:00Z",
                ),
                activeDuration: "2280s",
                metricsSummary: {
                  distanceMillimeters: 7_200_000,
                  caloriesKcal: 560,
                  steps: "6400",
                  averageHeartRateBeatsPerMinute: "151",
                  elevationGainMillimeters: 42_000,
                },
              },
            },
          },
          {
            dataType: "sleep",
            dataPoint: {
              name: "users/me/dataTypes/sleep/dataPoints/sl-1",
              sleep: {
                interval: interval(
                  "2026-11-01T23:00:00Z",
                  "2026-11-02T00:00:00Z",
                ),
                metadata: { nap: false },
                stages: [
                  {
                    type: "LIGHT",
                    startTime: "2026-11-01T23:00:00Z",
                    endTime: "2026-11-01T23:30:00Z",
                  },
                  {
                    type: "REM",
                    startTime: "2026-11-01T23:30:00Z",
                    endTime: "2026-11-02T00:00:00Z",
                  },
                ],
                summary: {
                  minutesAsleep: "55",
                  minutesAwake: "5",
                  minutesInSleepPeriod: "60",
                  stagesSummary: [
                    { type: "LIGHT", minutes: "30", count: "1" },
                    { type: "REM", minutes: "25", count: "1" },
                  ],
                },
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
      name: "Morning run",
      interval: { start: "2026-11-01T07:00:00.000Z", durationSeconds: 2400 },
      provenance: {
        source: {
          provider: "google-health",
          originalSource: "com.example.tracker",
          device: {
            manufacturer: "Example",
            model: "Example Watch",
            deviceType: "watch",
          },
        },
      },
    });
    expect(exercise && metric(exercise, "fitdata:distance")?.value).toBe(7200);
    expect(exercise && metric(exercise, "fitdata:steps")?.value).toBe(6400);
    expect(exercise && metric(exercise, "fitdata:heart_rate_mean")?.value).toBe(
      151,
    );
    expect(exercise && metric(exercise, "fitdata:elevation_gain")?.value).toBe(
      42,
    );
    expect(exercise && metric(exercise, "fitdata:active_time")?.value).toBe(
      2280,
    );
    expect(exercise && metric(exercise, "fitdata:energy_total")?.value).toBe(
      560,
    );
    expect(sleep).toMatchObject({ kind: "health.sleep", isNap: false });
    expect(sleep?.stages).toEqual([
      { stage: "fitdata:light", offsetSeconds: 0, durationSeconds: 1800 },
      { stage: "fitdata:rem", offsetSeconds: 1800, durationSeconds: 1800 },
    ]);
    expect(sleep && metric(sleep, "fitdata:sleep_duration")?.value).toBe(55);
    expect(sleep && metric(sleep, "fitdata:sleep_rem_duration")?.value).toBe(
      25,
    );
  });

  it("maps sample, interval, and daily data types with v4 units", () => {
    const [heartRate, weight, steps, rhr] = records(
      mapGoogleHealthDataPoints(
        [
          {
            dataType: "heart-rate",
            dataPoint: {
              heartRate: {
                sampleTime: sampleTime("2026-11-01T08:00:00Z"),
                beatsPerMinute: "72",
              },
            },
          },
          {
            dataType: "weight",
            dataPoint: {
              weight: {
                sampleTime: sampleTime("2026-11-01T07:00:00Z"),
                weightGrams: 71_500,
              },
            },
          },
          {
            dataType: "steps",
            dataPoint: {
              steps: {
                interval: interval(
                  "2026-11-01T08:00:00Z",
                  "2026-11-01T08:15:00Z",
                ),
                count: "1200",
              },
            },
          },
          {
            dataType: "daily-resting-heart-rate",
            dataPoint: {
              dailyRestingHeartRate: {
                date: { year: 2026, month: 11, day: 1 },
                beatsPerMinute: "54",
              },
            },
          },
        ],
        context,
      ),
    );
    expect(heartRate).toMatchObject({
      metric: "fitdata:heart_rate",
      time: { kind: "instant", at: "2026-11-01T08:00:00.000Z" },
      value: { kind: "quantity", value: 72, unit: "/min" },
    });
    expect(weight).toMatchObject({
      metric: "fitdata:body_mass",
      value: { kind: "quantity", value: 71.5, unit: "kg" },
    });
    expect(steps?.time).toEqual({
      kind: "interval",
      start: "2026-11-01T08:00:00.000Z",
      durationSeconds: 900,
    });
    expect(rhr).toMatchObject({
      kind: "core.summary",
      time: { kind: "date", date: "2026-11-01" },
    });
    expect(rhr && metric(rhr, "fitdata:heart_rate_resting")?.value).toBe(54);
  });

  it("keeps unnamed data points from two devices for the same interval apart", () => {
    const steps = (formFactor: string, count: string) => ({
      dataType: "steps",
      dataPoint: {
        dataSource: { device: { manufacturer: "Example", formFactor } },
        steps: {
          interval: interval("2026-11-01T08:00:00Z", "2026-11-01T08:01:00Z"),
          count,
        },
      },
    });
    const input = [steps("PHONE", "30"), steps("WATCH", "31")];
    const out = records(mapGoogleHealthDataPoints(input, context));
    expect(out).toHaveLength(2);
    expect(new Set(out.map((r) => r.id)).size).toBe(2);
    const replay = records(mapGoogleHealthDataPoints(input, context));
    expect(replay.map((r) => r.id)).toEqual(out.map((r) => r.id));
  });

  it("uses the fallback ID for an empty name and keeps web clients apart", () => {
    const weight = (webClientId: string) => ({
      dataType: "weight",
      dataPoint: {
        name: "",
        dataSource: {
          platform: "GOOGLE_WEB_API",
          application: { webClientId },
        },
        weight: {
          sampleTime: sampleTime("2026-11-01T07:00:00Z"),
          weightGrams: 71_500,
        },
      },
    });
    const input = [weight("client-a"), weight("client-b")];
    const out = records(mapGoogleHealthDataPoints(input, context));
    expect(new Set(out.map((r) => r.id)).size).toBe(2);
    const replay = records(mapGoogleHealthDataPoints(input, context));
    expect(replay.map((r) => r.id)).toEqual(out.map((r) => r.id));
  });

  it("reports a data point without its type-specific value", () => {
    const result = mapGoogleHealthDataPoints(
      [{ dataType: "heart-rate", dataPoint: { weight: { weightGrams: 1 } } }],
      { ...context, mode: "partial" },
    );
    expect(result.report.issues[0]?.code).toBe("no_mapped_values");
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

  it("keeps the whole measure group as source when the first measure is unsupported", () => {
    const group = {
      grpid: 103,
      date: 1793520000,
      category: 1,
      measures: [
        { value: 215, type: 12, unit: -1 },
        { value: 72300, type: 1, unit: -3 },
      ],
    };
    const [weight] = records(mapWithingsMeasureGroups([group], context));
    expect(JSON.stringify(weight?.extensions)).toContain('"type":12');
    expect(JSON.stringify(weight?.extensions)).toContain('"value":72300');
  });

  it("rejects an out-of-range exponent without failing the batch", () => {
    const result = mapWithingsMeasureGroups(
      [
        {
          grpid: 104,
          date: 1793520000,
          measures: [{ value: 1, type: 1, unit: 9007199254740991 }],
        },
        {
          grpid: 105,
          date: 1793520000,
          measures: [{ value: 70, type: 1, unit: 0 }],
        },
      ],
      { ...context, mode: "partial" },
    );
    expect(result.status).toBe("partial");
    if (result.status !== "rejected")
      expect(result.document.records).toHaveLength(1);
  });

  it("maps workouts with active energy and floors climbed", () => {
    const [w] = records(
      mapWithingsWorkouts(
        [
          {
            id: 9001,
            category: 28,
            startdate: 1793520000,
            enddate: 1793523600,
            data: { calories: 180, elevation: 9, hr_average: 96 },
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
    expect(w && metric(w, "fitdata:floors_climbed")).toEqual({
      metric: "fitdata:floors_climbed",
      value: 9,
      unit: "1",
    });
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
