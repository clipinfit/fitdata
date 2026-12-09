import { describe, expect, it } from "vitest";
import {
  documentHeader,
  parseJsonLines,
  serializeJsonLines,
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

describe("offline multi-provider integration", () => {
  it("imports multiple wearable and activity providers into a validated portable document", () => {
    const results = [
      mapGarminActivities(load("tests/fixtures/garmin.json"), context),
      mapGarminDailies(load("tests/fixtures/garmin-daily.json"), context),
      mapStravaActivities(load("tests/fixtures/strava.json"), context),
      mapWearablesEvents(load("tests/fixtures/wearables-events.json"), context),
      mapWearablesPoints(load("tests/fixtures/wearables-points.json"), context),
    ];
    const records = results.flatMap((result) => {
      if (result.status === "rejected")
        throw new Error(JSON.stringify(result.report));
      return result.document.records;
    });
    const validated = validateDocument({ ...documentHeader, records });
    expect(validated.ok).toBe(true);
    if (!validated.ok) throw new Error(JSON.stringify(validated.issues));
    const parsed = parseJsonLines(serializeJsonLines(validated.value));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value).toEqual(validated.value);
    expect(
      records.filter((r) => r.kind === "fitness.workout").length,
    ).toBeGreaterThanOrEqual(3);
    expect(findRecord(records, "health.sleep").stages.length).toBeGreaterThan(
      0,
    );
    expect(findRecord(records, "core.summary").scope).toBeDefined();
    expect(findRecord(records, "core.measurement").metric).toBeTruthy();
  });
});
