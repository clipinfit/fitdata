import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  mapWearablesPoints,
  WEARABLES_PROVIDER_SCORE_MAP,
  WEARABLES_SERIES_MAP,
  WEARABLES_UNMAPPED_SERIES,
  wearablesProviderNamespace,
} from "../src/mappers/index.js";
import { context } from "./helpers.js";

// Stored copy of the upstream SERIES_TYPES. When convex-wearables adds or
// removes a series type, refresh this file and review every difference.
const upstream = JSON.parse(
  readFileSync(
    new URL("./fixtures/convex-wearables-series-types.json", import.meta.url),
    "utf8",
  ),
) as { version: string; seriesTypes: Record<string, string> };

const point = (provider: string, seriesType: string, value: number) => ({
  provider,
  dataSourceId: "ds-1",
  seriesType,
  point: { timestamp: 1793518200000, value, resolution: "raw" },
});

function measurement(provider: string, seriesType: string, value: number) {
  const result = mapWearablesPoints([point(provider, seriesType, value)], {
    ...context,
    sourceRetention: "omit",
  });
  expect(result.status).toBe("complete");
  if (result.status === "rejected") throw new Error("rejected");
  const record = result.document.records[0];
  if (record?.kind !== "core.measurement") throw new Error("no measurement");
  return record;
}

describe("convex-wearables series crosswalk", () => {
  it(`reviews every upstream ${upstream.version} series type exactly once`, () => {
    const upstreamKeys = Object.keys(upstream.seriesTypes).sort();
    const groups = [
      Object.keys(WEARABLES_SERIES_MAP),
      Object.keys(WEARABLES_PROVIDER_SCORE_MAP),
      Object.keys(WEARABLES_UNMAPPED_SERIES),
    ];
    const reviewed = groups.flat().sort();
    expect(new Set(reviewed).size).toBe(reviewed.length);
    expect(reviewed).toEqual(upstreamKeys);
  });

  it("maps the series types added in 2.1.0 to shared codes", () => {
    const cases: Array<[string, number, string, string]> = [
      ["active_energy", 420, "fitdata:energy_active", "kcal"],
      ["total_energy", 2400, "fitdata:energy_total", "kcal"],
      ["bone_mass", 3.1, "fitdata:bone_mass", "kg"],
      ["body_water_percentage", 55.2, "fitdata:body_water", "%"],
      [
        "skin_temperature_deviation",
        -0.3,
        "fitdata:skin_temperature_deviation",
        "K",
      ],
      ["elevation", 412, "fitdata:altitude", "m"],
      [
        "withings_pulse_wave_velocity",
        7.4,
        "fitdata:pulse_wave_velocity",
        "m/s",
      ],
    ];
    for (const [seriesType, value, metric, unit] of cases) {
      const record = measurement("garmin", seriesType, value);
      expect(record.metric).toBe(metric);
      expect(record.value).toEqual({ kind: "quantity", value, unit });
    }
  });

  it("keeps provider-defined scores in the provider namespace", () => {
    expect(measurement("oura", "recovery_score", 82).metric).toBe(
      "oura:readiness_score",
    );
    expect(measurement("ultrahuman", "recovery_score", 71).metric).toBe(
      "ultrahuman:recovery_index",
    );
    expect(measurement("whoop", "recovery_score", 64).metric).toBe(
      "whoop:recovery_score",
    );
    expect(measurement("oura", "breathing_disturbance_index", 3).metric).toBe(
      "oura:breathing_disturbance_index",
    );
    expect(wearablesProviderNamespace("google_health")).toBe("google-health");
    expect(wearablesProviderNamespace("__")).toBe("convex-wearables");
  });

  it("explains why a reviewed series type has no mapping yet", () => {
    const result = mapWearablesPoints([point("apple", "push_count", 12)], {
      ...context,
      mode: "partial",
    });
    expect(result.report.issues[0]?.code).toBe("unsupported_series");
    expect(result.report.issues[0]?.message).toContain("Wheelchair push");
  });

  it("does not report convex-wearables 2.1.0 vascular age as metabolic age", () => {
    const result = mapWearablesPoints(
      [point("withings", "withings_metabolic_age", 41)],
      { ...context, mode: "partial" },
    );
    if (result.status !== "rejected")
      expect(result.document.records).toHaveLength(0);
    expect(result.report.issues[0]?.code).toBe("unsupported_series");
    expect(result.report.issues[0]?.message).toContain("vascular age");
  });
});
