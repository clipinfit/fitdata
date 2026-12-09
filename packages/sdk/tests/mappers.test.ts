import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  parseDocument,
  serializeDocument,
  validateDocument,
} from "../src/index.js";
import {
  mapGarminActivities,
  mapGarminDailies,
  mapStravaActivities,
  mapWearablesEvents,
  mapWearablesPoints,
} from "../src/mappers/index.js";
import { context, findRecord, load } from "./helpers.js";

function stravaInput() {
  return z
    .array(
      z.strictObject({
        activity: z.record(z.string(), z.unknown()),
        streams: z.record(z.string(), z.record(z.string(), z.unknown())),
      }),
    )
    .parse(load("tests/fixtures/strava.json"));
}
function firstStrava() {
  const [r] = stravaInput();
  if (!r) throw new Error("Missing fixture");
  return r;
}
describe("provider fixtures", () => {
  it("preserves distinct unknown sport names without dictionary collisions", () => {
    const source = firstStrava();
    const sports = [
      "toString",
      "new sport",
      "new/sport",
      "encoded_6e65772073706f7274",
    ];
    const mapped = sports.map((sport_type, index) => {
      const result = mapStravaActivities(
        [
          {
            activity: {
              ...source.activity,
              id: String(1000 + index),
              sport_type,
            },
          },
        ],
        context,
      );
      if (result.status === "rejected")
        throw new Error(JSON.stringify(result.report));
      return findRecord(result.document.records, "fitness.workout").sport;
    });
    expect(mapped[0]).toBe("strava:toString");
    expect(new Set(mapped).size).toBe(sports.length);
  });
  it("rejects unrecognized wearable series with prototype property names", () => {
    const result = mapWearablesPoints(
      [
        {
          provider: "test",
          dataSourceId: "watch",
          seriesType: "toString",
          point: { timestamp: 1793518200000, value: 110, resolution: "raw" },
        },
      ],
      context,
    );
    expect(result.status).toBe("rejected");
    expect(result.report.rejectedItems).toBe(1);
  });
  it.each([
    ["strava", mapStravaActivities, 3],
    ["garmin", mapGarminActivities, 6],
    ["garmin-daily", mapGarminDailies, 1],
    ["wearables-events", mapWearablesEvents, 2],
    ["wearables-points", mapWearablesPoints, 2],
  ])("maps %s through validation and serialization", (name, map, count) => {
    const result = map(load(`tests/fixtures/${name}.json`), context);
    expect(result.status).toBe("complete");
    if (result.status === "rejected")
      throw new Error(JSON.stringify(result.report));
    expect(result.report.outputRecords).toBe(count);
    expect(validateDocument(result.document).ok).toBe(true);
    const roundtrip = parseDocument(serializeDocument(result.document));
    expect(roundtrip.ok).toBe(true);
    if (roundtrip.ok) expect(roundtrip.value).toEqual(result.document);
  });
  it("keeps Strava mechanical work distinct from source calories", () => {
    const r = mapStravaActivities(stravaInput(), context);
    if (r.status === "rejected") throw new Error("Rejected fixture");
    const a = findRecord(r.document.records, "fitness.workout");
    expect(a.interval.start).toBe("2026-11-01T07:30:00Z");
    expect(a.movingSeconds).toBe(570);
    expect(a.metrics).toContainEqual({
      metric: "fitdata:mechanical_work",
      value: 91.2,
      unit: "kJ",
    });
    expect(a.metrics).toContainEqual({
      metric: "strava:calories",
      value: 130,
      unit: "kcal",
    });
    expect(a.extensions?.["strava:source"]).toMatchObject({
      activity: { future_field: { retain: true } },
    });
    expect(r.report.issues).toContainEqual(
      expect.objectContaining({ code: "preserved_unmapped_stream" }),
    );
  });
  it("preserves missing samples and does not label Strava streams as raw", () => {
    const r = mapStravaActivities(stravaInput(), context);
    if (r.status === "rejected") throw new Error("Rejected fixture");
    const series = findRecord(r.document.records, "core.series");
    expect(series.samples).toEqual([[105], [110], [null], [143]]);
    expect(series.resolution).toBe("downsampled");
  });
  it("has stable IDs across import times, but isolates subjects", () => {
    const a = mapStravaActivities(stravaInput(), context);
    const b = mapStravaActivities(stravaInput(), {
      ...context,
      importedAt: "2026-11-02T12:00:00Z",
    });
    const c = mapStravaActivities(stravaInput(), {
      ...context,
      subject: "test:another",
    });
    if (
      a.status === "rejected" ||
      b.status === "rejected" ||
      c.status === "rejected"
    )
      throw new Error("Rejected fixture");
    expect(a.document.records.map((r) => r.id)).toEqual(
      b.document.records.map((r) => r.id),
    );
    expect(a.document.records.map((r) => r.id)).not.toEqual(
      c.document.records.map((r) => r.id),
    );
  });
  it("rejects malformed source items atomically, or returns an explicit partial batch", () => {
    const valid = firstStrava();
    const invalid = {
      ...valid,
      activity: { ...valid.activity, id: 91002, moving_time: 601 },
    };
    const strict = mapStravaActivities([valid, invalid], context);
    expect(strict.status).toBe("rejected");
    expect(strict).not.toHaveProperty("document");
    expect(strict.report.outputRecords).toBe(0);
    const partial = mapStravaActivities([valid, invalid], {
      ...context,
      mode: "partial",
    });
    expect(partial.status).toBe("partial");
    expect(partial.report).toMatchObject({
      sourceItems: 2,
      acceptedItems: 1,
      rejectedItems: 1,
      outputRecords: 3,
    });
  });
  it("rejects a stream with different alignment", () => {
    const input = firstStrava();
    const result = mapStravaActivities(
      [
        {
          ...input,
          streams: {
            ...input.streams,
            heartrate: {
              data: [100],
              original_size: 1,
              series_type: "distance",
            },
          },
        },
      ],
      context,
    );
    expect(result.status).toBe("rejected");
    expect(result.report.issues).toContainEqual(
      expect.objectContaining({ code: "unaligned_stream" }),
    );
  });
  it("does not manufacture a missing time stream", () => {
    const input = firstStrava();
    const { time: _time, ...streams } = input.streams;
    expect(mapStravaActivities([{ ...input, streams }], context).status).toBe(
      "rejected",
    );
  });
  it("rejects unsafe numeric source identifiers, but accepts string identifiers", () => {
    const input = firstStrava();
    expect(
      mapStravaActivities(
        [{ ...input, activity: { ...input.activity, id: 9007199254740992 } }],
        context,
      ).status,
    ).toBe("rejected");
    expect(
      mapStravaActivities(
        [{ ...input, activity: { ...input.activity, id: "9007199254740992" } }],
        context,
      ).status,
    ).toBe("complete");
  });
  it("requires subject context and rejects duplicate source IDs", () => {
    expect(
      mapStravaActivities(stravaInput(), { ...context, subject: "" }).status,
    ).toBe("rejected");
    expect(
      mapStravaActivities([firstStrava(), firstStrava()], context).report
        .issues,
    ).toContainEqual(
      expect.objectContaining({ code: "duplicate_source_identity" }),
    );
  });
  it("redacts credentials even when nested in otherwise preserved source data", () => {
    const input = firstStrava();
    const result = mapStravaActivities(
      [
        {
          ...input,
          activity: {
            ...input.activity,
            nested: { access_token: "secret-example", keep: 3 },
          },
        },
      ],
      context,
    );
    expect(result.status).toBe("complete");
    if (result.status === "rejected") return;
    expect(JSON.stringify(result.document)).not.toContain("secret-example");
    expect(result.report.issues).toContainEqual(
      expect.objectContaining({ code: "redacted_credential" }),
    );
  });
  it("uses Garmin Unix time without adding the local offset", () => {
    const result = mapGarminActivities(
      load("tests/fixtures/garmin.json"),
      context,
    );
    if (result.status === "rejected") throw new Error("Rejected fixture");
    expect(
      findRecord(result.document.records, "fitness.workout").interval.start,
    ).toBe("2026-11-01T07:30:00.000Z");
    expect(result.report.issues).toContainEqual(
      expect.objectContaining({ code: "duration_assumption" }),
    );
    const hr = result.document.records.find(
      (r) =>
        r.kind === "core.series" &&
        r.channels[0]?.metric === "fitdata:heart_rate",
    );
    expect(hr).toMatchObject({ samples: [[101], [null]] });
  });
  it("keeps Garmin activity windows distinct from timer durations", () => {
    const result = mapGarminActivities(
      load("tests/fixtures/garmin.json"),
      context,
    );
    if (result.status === "rejected") throw new Error("Rejected fixture");
    expect(
      result.document.records.find(
        (r) => r.kind === "fitness.workout" && r.sport === "fitdata:cycling",
      ),
    ).toMatchObject({ interval: { durationSeconds: 900 }, movingSeconds: 800 });
  });
  it("does not invent total energy or a timezone for Garmin daily data", () => {
    const daily = z
      .array(z.record(z.string(), z.unknown()))
      .parse(load("tests/fixtures/garmin-daily.json"));
    const [first] = daily;
    if (!first) throw new Error("Missing fixture");
    const { bmrKilocalories: _bmr, ...onlyActive } = first;
    const result = mapGarminDailies([onlyActive], context);
    if (result.status === "rejected") throw new Error("Rejected fixture");
    const record = findRecord(result.document.records, "core.summary");
    expect(record.time).toEqual({ kind: "date", date: "2026-11-01" });
    expect((record.metrics ?? []).map((m) => m.metric)).not.toContain(
      "fitdata:energy_total",
    );
    expect((record.metrics ?? []).map((m) => m.metric)).not.toContain(
      "fitdata:energy_basal",
    );
  });
  it("preserves rollup resolution and multi-stat values instead of emitting a raw measurement", () => {
    const result = mapWearablesPoints(
      load("tests/fixtures/wearables-points.json"),
      context,
    );
    if (result.status === "rejected") throw new Error("Rejected fixture");
    expect(findRecord(result.document.records, "core.summary")).toMatchObject({
      scope: { kind: "interval" },
      statistic: "mean",
      weighting: "samples",
      sampleCount: 30,
      time: { kind: "interval", durationSeconds: 900 },
      rollups: [
        expect.objectContaining({
          metric: "fitdata:heart_rate",
          unit: "/min",
          count: 30,
          weighting: "samples",
        }),
      ],
    });
  });
});
