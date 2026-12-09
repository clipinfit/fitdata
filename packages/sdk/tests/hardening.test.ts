import { describe, expect, it } from "vitest";
import {
  documentHeader,
  FORMAT_VERSION,
  parseJsonLinesStream,
  serializeJsonLinesStream,
  validateDocument,
} from "../src/index.js";
import {
  mapAppleHealth,
  mapFitMessages,
  mapGpx,
  mapHealthConnect,
  mapHevyCsv,
  mapOpenFoodFactsProducts,
  mapStrongCsv,
  mapWearablesEvents,
  mapWearablesMenstrualCycles,
  mapWearablesPoints,
  WEARABLES_SERIES_MAP,
} from "../src/mappers/index.js";
import { context } from "./helpers.js";

describe("profile negotiation and streaming JSONL", () => {
  it("rejects unknown requiredProfiles and enforces closed_graph + tombstone targetKind", () => {
    const unknown = validateDocument({
      ...documentHeader,
      requiredProfiles: ["vendor:unknown_profile"],
      records: [],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok)
      expect(
        unknown.issues.some((i) => i.code === "unknown_required_profile"),
      ).toBe(true);

    const openWithClosedProfile = validateDocument({
      ...documentHeader,
      references: "external",
      requiredProfiles: ["fitdata:profile.closed_graph"],
      records: [],
    });
    expect(openWithClosedProfile.ok).toBe(false);
    if (!openWithClosedProfile.ok)
      expect(
        openWithClosedProfile.issues.some(
          (i) => i.code === "closed_graph_required",
        ),
      ).toBe(true);

    const badTombstone = validateDocument({
      ...documentHeader,
      domainVersions: { core: FORMAT_VERSION },
      records: [
        {
          kind: "core.measurement",
          id: "m-1",
          revision: 1,
          metric: "fitdata:steps",
          time: { kind: "instant", at: "2026-11-01T10:00:00Z" },
          value: { kind: "quantity", value: 100, unit: "1" },
        },
        {
          kind: "core.tombstone",
          id: "m-1",
          revision: 2,
          targetKind: "fitness.workout",
        },
      ],
    });
    expect(badTombstone.ok).toBe(false);
    if (!badTombstone.ok)
      expect(
        badTombstone.issues.some((i) => i.code === "tombstone_kind_mismatch"),
      ).toBe(true);
  });

  it("streams JSONL incrementally and supports cancellation", async () => {
    const doc = validateDocument({
      ...documentHeader,
      subject: "example:athlete",
      records: [
        {
          kind: "core.measurement",
          id: "s-1",
          revision: 1,
          metric: "fitdata:heart_rate",
          time: { kind: "instant", at: "2026-11-01T08:00:00Z" },
          value: { kind: "quantity", value: 62, unit: "/min" },
        },
        {
          kind: "core.measurement",
          id: "s-2",
          revision: 1,
          metric: "fitdata:heart_rate",
          time: { kind: "instant", at: "2026-11-01T08:01:00Z" },
          value: { kind: "quantity", value: 64, unit: "/min" },
        },
      ],
    });
    if (!doc.ok) throw new Error("Expected valid doc");
    const { records, ...header } = doc.value;
    const lines = [...serializeJsonLinesStream(header, records)];
    const events = [];
    for await (const ev of parseJsonLinesStream(lines)) events.push(ev);
    expect(events).toHaveLength(4);
    expect(events[0]?.kind).toBe("header");
    expect(events[1]?.kind).toBe("record");
    expect(events[2]?.kind).toBe("record");
    expect(events[3]?.kind).toBe("complete");

    const controller = new AbortController();
    controller.abort();
    const aborted = [];
    for await (const ev of parseJsonLinesStream(lines, {
      signal: controller.signal,
    }))
      aborted.push(ev);
    expect(aborted[0]?.kind).toBe("error");
  });
});

describe("expanded wearables, FIT, native health, CSV, GPX, and OFF mappers", () => {
  it("maps expanded convex-wearables series, workout segments/zones, sleep metrics, and menstrual cycles", () => {
    expect(Object.keys(WEARABLES_SERIES_MAP).length).toBeGreaterThanOrEqual(80);
    const pts = mapWearablesPoints(
      [
        {
          provider: "garmin",
          dataSourceId: "ds-1",
          seriesType: "oxygen_saturation",
          point: { timestamp: 1793518200000, value: 98, resolution: "raw" },
        },
        {
          provider: "garmin",
          dataSourceId: "ds-1",
          seriesType: "running_ground_contact_time",
          point: {
            timestamp: 1793518200000,
            value: 235,
            resolution: "rollup",
            bucketMinutes: 5,
            avg: 235,
            min: 220,
            max: 252,
            last: 230,
            count: 50,
          },
        },
      ],
      context,
    );
    expect(pts.status).toBe("complete");

    const ev = mapWearablesEvents(
      [
        {
          provider: "garmin",
          dataSourceId: "ds-1",
          deviceModel: "Forerunner 965",
          softwareVersion: "20.26",
          event: {
            _id: "w-1",
            category: "workout",
            type: "running",
            startDatetime: 1793518200000,
            endDatetime: 1793520000000,
            distance: 5000,
            segments: [
              {
                kind: "lap",
                index: 0,
                elapsedSeconds: 300,
                timerSeconds: 298,
                distanceMeters: 1000,
                averageHeartRate: 150,
              },
            ],
            zones: [
              {
                kind: "heart_rate",
                zone: 3,
                lowerBound: 145,
                upperBound: 162,
                seconds: 1200,
              },
            ],
          },
        },
        {
          provider: "whoop",
          dataSourceId: "ds-2",
          event: {
            _id: "sl-1",
            category: "sleep",
            startDatetime: 1793484000000,
            endDatetime: 1793512800000,
            sleepTotalDurationMinutes: 440,
            sleepTimeInBedMinutes: 480,
            sleepEfficiencyScore: 91.7,
            sleepDeepMinutes: 95,
            sleepRemMinutes: 110,
            sleepLightMinutes: 235,
            sleepAwakeMinutes: 40,
          },
        },
      ],
      context,
    );
    expect(ev.status).toBe("complete");
    if (ev.status !== "rejected") {
      const sleep = ev.document.records.find((r) => r.kind === "health.sleep");
      expect(sleep?.kind === "health.sleep" && sleep.metrics.length).toBe(7);
    }

    const cycles = mapWearablesMenstrualCycles(
      [
        {
          _id: "mc-1",
          provider: "garmin",
          periodStartDate: "2026-11-01",
          dayInCycle: 3,
          cycleLength: 28,
          periodLength: 5,
          currentPhaseType: "MENSTRUAL",
          isPredictedCycle: false,
        },
      ],
      context,
    );
    expect(cycles.status).toBe("complete");
  });

  it("maps decoded FIT messages with laps, sets, zones, and time series", () => {
    const res = mapFitMessages(
      [
        {
          id: "fit-1001",
          device: { manufacturer: "Garmin", product: "Edge 1040" },
          session: {
            sport: "cycling",
            start_time: "2026-11-01T08:00:00Z",
            total_elapsed_time: 1800,
            total_timer_time: 1750,
            total_distance: 15000,
            avg_power: 225,
            avg_heart_rate: 156,
          },
          laps: [
            {
              total_elapsed_time: 900,
              total_timer_time: 890,
              total_distance: 7500,
              avg_power: 230,
            },
          ],
          zones: [
            {
              kind: "power",
              zone: 3,
              low_value: 200,
              high_value: 245,
              time_in_zone: 1100,
            },
          ],
          records: [
            {
              timestamp: "2026-11-01T08:00:00Z",
              heart_rate: 130,
              power: 210,
              position_lat: 40.4168,
              position_long: -3.7038,
            },
            {
              timestamp: "2026-11-01T08:00:05Z",
              heart_rate: 138,
              power: 230,
              position_lat: 40.417,
              position_long: -3.7035,
            },
          ],
        },
      ],
      context,
    );
    expect(res.status).toBe("complete");
    if (res.status !== "rejected") expect(res.document.records).toHaveLength(2);
  });

  it("keeps Apple HealthKit and Android Health Connect strictly separate", () => {
    const applePayload = [
      {
        recordKind: "quantity",
        uuid: "hk-1",
        identifier: "HKQuantityTypeIdentifierHeartRateVariabilitySDNN",
        startDate: "2026-11-01T07:00:00Z",
        endDate: "2026-11-01T07:00:00Z",
        value: 58,
        deviceModel: "Watch Ultra 2",
      },
      {
        recordKind: "sleep",
        uuid: "hk-sleep-1",
        startDate: "2026-11-01T00:00:00Z",
        endDate: "2026-11-01T07:00:00Z",
        stages: [
          {
            value: "HKCategoryValueSleepAnalysisAsleepDeep",
            startDate: "2026-11-01T01:00:00Z",
            endDate: "2026-11-01T02:30:00Z",
          },
        ],
      },
    ];
    const hcPayload = [
      {
        recordType: "SleepSession",
        metadata: {
          id: "hc-sleep-1",
          dataOrigin: "com.google.android.apps.fitness",
        },
        startTime: "2026-11-01T00:00:00Z",
        endTime: "2026-11-01T07:00:00Z",
        stages: [
          {
            stage: 5,
            startTime: "2026-11-01T01:00:00Z",
            endTime: "2026-11-01T02:30:00Z",
          },
        ],
      },
      {
        recordType: "HeartRate",
        metadata: {
          id: "hc-hr-1",
          deviceManufacturer: "Google",
          deviceModel: "Pixel Watch 3",
        },
        startTime: "2026-11-01T08:00:00Z",
        endTime: "2026-11-01T08:01:00Z",
        samples: [
          { time: "2026-11-01T08:00:00Z", beatsPerMinute: 72 },
          { time: "2026-11-01T08:00:30Z", beatsPerMinute: 75 },
        ],
      },
    ];
    expect(mapAppleHealth(applePayload, context).status).toBe("complete");
    expect(mapHealthConnect(hcPayload, context).status).toBe("complete");
    // Cross-platform payloads must be rejected rather than silently misread.
    expect(mapAppleHealth(hcPayload, context).status).toBe("rejected");
    expect(mapHealthConnect(applePayload, context).status).toBe("rejected");
  });

  it("maps Hevy CSV, Strong CSV, GPX, and Open Food Facts v3.6 products", () => {
    const hevyCsv = [
      "title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps,rpe",
      '"Upper A","2026-11-01 09:00:00","2026-11-01 09:45:00","Bench Press",0,warmup,40,10,5',
      '"Upper A","2026-11-01 09:00:00","2026-11-01 09:45:00","Bench Press",1,normal,80,5,8',
    ].join("\n");
    expect(mapHevyCsv(hevyCsv, context).status).toBe("complete");

    const strongCsv = [
      "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,RPE",
      '"2026-11-01 10:00:00","Lower A","50m","Back Squat",W,60,8,5',
      '"2026-11-01 10:00:00","Lower A","50m","Back Squat",1,110,5,8.5',
    ].join("\n");
    expect(mapStrongCsv(strongCsv, context).status).toBe("complete");

    const gpx = `<?xml version="1.0"?><gpx version="1.1"><trk><name>Morning Loop</name><trkseg>
      <trkpt lat="40.4168" lon="-3.7038"><ele>650</ele><time>2026-11-01T07:00:00Z</time><extensions><hr>132</hr></extensions></trkpt>
      <trkpt lat="40.4170" lon="-3.7035"><ele>652</ele></trkpt>
      <trkpt lat="40.4175" lon="-3.7030"><ele>655</ele><time>2026-11-01T07:00:10Z</time><extensions><hr>140</hr></extensions></trkpt>
    </trkseg></trk></gpx>`;
    const gpxRes = mapGpx(gpx, context);
    expect(gpxRes.status).toBe("complete");
    expect(gpxRes.report.issues).toContainEqual(
      expect.objectContaining({ code: "untimed_trackpoints_skipped" }),
    );

    const offRes = mapOpenFoodFactsProducts(
      [
        {
          code: "8410000123456",
          product_name: "Greek Yogurt Natural",
          brands: "Example Dairy",
          lang: "en",
          nutrition_data_per: "100g",
          serving_size: "1 pot (125 g)",
          serving_quantity: 125,
          serving_quantity_unit: "g",
          allergens_tags: ["en:milk"],
          traces_tags: ["en:nuts"],
          nutriments: {
            "energy-kcal_100g": 62,
            proteins_100g: 10,
            carbohydrates_100g: 3.5,
            fat_100g: 0.4,
            salt_100g: 0.1,
          },
        },
      ],
      context,
    );
    expect(offRes.status).toBe("complete");
  });
});

describe("pre-launch P0 and P1 audit regressions", () => {
  it("enforces subject identity regardless of record order and rejects tombstones on versioned definitions", () => {
    const baseHeader = {
      format: "fitdata" as const,
      version: "0.1.0-beta.1" as const,
      references: "closed" as const,
    };
    const rec = (revision: number, subject?: string) => ({
      kind: "core.measurement" as const,
      id: "m-order",
      revision,
      ...(subject ? { subject } : {}),
      metric: "fitdata:heart_rate",
      time: { kind: "instant" as const, at: "2026-11-01T08:00:00Z" },
      value: { kind: "quantity" as const, value: 60 + revision, unit: "/min" },
    });
    const order1 = validateDocument({
      ...baseHeader,
      records: [rec(1, "subject:a"), rec(2), rec(3, "subject:b")],
    });
    const order2 = validateDocument({
      ...baseHeader,
      records: [rec(1, "subject:a"), rec(2, "subject:b"), rec(3)],
    });
    expect(order1.ok).toBe(false);
    expect(order2.ok).toBe(false);
    if (!order1.ok)
      expect(order1.issues.map((i) => i.code)).toContain("identity_changed");
    if (!order2.ok)
      expect(order2.issues.map((i) => i.code)).toContain("identity_changed");

    const defTombstone = validateDocument({
      ...baseHeader,
      records: [
        {
          kind: "health.biomarker",
          id: "demo:marker",
          version: "1",
          names: [{ language: "en", text: "Demo Marker" }],
          aliases: [],
          description: "Test biomarker",
        },
        {
          kind: "core.tombstone",
          id: "demo:marker",
          revision: 1,
          targetKind: "health.biomarker",
        },
      ],
    });
    expect(defTombstone.ok).toBe(false);
    if (!defTombstone.ok)
      expect(defTombstone.issues.map((i) => i.code)).toContain(
        "tombstone_versioned_target",
      );
  });

  it("enforces food derivedFrom closure, nutrient units, and streaming profile checks", async () => {
    const missingDerived = validateDocument({
      format: "fitdata",
      version: "0.1.0-beta.1",
      references: "closed",
      records: [
        {
          kind: "nutrition.food",
          id: "demo:food-child",
          version: "1",
          derivedFrom: { id: "demo:food-parent", version: "1" },
          names: [{ language: "en", text: "Child food" }],
          foodType: "custom",
          identifiers: [],
          sources: [{ system: "demo:src", id: "1" }],
          servings: [],
          compositions: [
            {
              id: "c1",
              state: "as_sold",
              basis: { kind: "mass", amount: 100, unit: "g" },
              nutrients: [
                {
                  nutrient: { id: "fitdata:protein", version: "999" },
                  value: {
                    kind: "quantity",
                    comparator: "=",
                    value: 10,
                    unit: "km",
                  },
                  method: "label",
                },
              ],
            },
          ],
        },
      ],
    });
    expect(missingDerived.ok).toBe(false);
    if (!missingDerived.ok) {
      const codes = missingDerived.issues.map((i) => i.code);
      expect(codes).toContain("missing_reference");
      expect(codes).toContain("nutrient_unit");
    }

    const strictLines = [
      JSON.stringify({
        format: "fitdata",
        version: "0.1.0-beta.1",
        requiredProfiles: [
          "fitdata:profile.audit",
          "fitdata:profile.multi_subject",
          "fitdata:profile.closed_graph",
        ],
        producer: { name: "test", version: "0.1.0-beta.1" },
        references: "closed",
      }),
      JSON.stringify({
        kind: "core.measurement",
        id: "m-stream-1",
        revision: 1,
        metric: "fitdata:heart_rate",
        time: { kind: "instant", at: "2026-11-01T08:00:00Z" },
        value: { kind: "quantity", value: 60, unit: "/min" },
      }),
    ];
    const events = [];
    for await (const ev of parseJsonLinesStream(strictLines, {
      verifyGraph: true,
    }))
      events.push(ev);
    expect(events[0]?.kind).toBe("header");
    expect(events[1]?.kind).toBe("error");
    if (events[1]?.kind === "error") {
      const codes = events[1].issues.map((i) => i.code);
      expect(codes).toContain("missing_subject");
      expect(codes).toContain("missing_recorded_at");
      expect(codes).toContain("missing_provenance");
    }
  });

  it("avoids wearable rollup ID collisions, versions OFF snapshots by content, and respects sourceRetention", () => {
    const pts = mapWearablesPoints(
      [
        {
          provider: "garmin",
          dataSourceId: "ds",
          seriesType: "heart_rate",
          point: { timestamp: 0, value: 60, resolution: "raw" },
        },
        {
          provider: "garmin",
          dataSourceId: "ds",
          seriesType: "heart_rate",
          point: {
            timestamp: 0,
            value: 62,
            resolution: "rollup",
            bucketMinutes: 5,
            avg: 62,
            count: 5,
          },
        },
        {
          provider: "garmin",
          dataSourceId: "ds",
          seriesType: "heart_rate",
          point: {
            timestamp: 0,
            value: 65,
            resolution: "rollup",
            bucketMinutes: 60,
            avg: 65,
            count: 60,
          },
        },
      ],
      { ...context, sourceRetention: "omit" },
    );
    expect(pts.status).toBe("complete");
    if (pts.status === "rejected") throw new Error(JSON.stringify(pts.report));
    const ids = pts.document.records.map((r) => r.id);
    expect(new Set(ids).size).toBe(3);
    for (const r of pts.document.records) {
      if (r.kind !== "core.tombstone") expect(r.extensions).toBeUndefined();
    }

    const off1 = mapOpenFoodFactsProducts(
      [
        {
          code: "123456",
          product_name: "Oat Drink",
          nutriments: { proteins_100g: 1.0 },
        },
      ],
      { ...context, sourceRetention: "omit" },
    );
    const off2 = mapOpenFoodFactsProducts(
      [
        {
          code: "123456",
          product_name: "Oat Drink",
          nutriments: { proteins_100g: 2.5 },
        },
      ],
      { ...context, sourceRetention: "omit" },
    );
    expect(off1.status).toBe("complete");
    expect(off2.status).toBe("complete");
    if (off1.status === "rejected" || off2.status === "rejected")
      throw new Error("Expected complete OFF mapping");
    const f1 = off1.document.records[0];
    const f2 = off2.document.records[0];
    expect(f1?.kind).toBe("nutrition.food");
    expect(f2?.kind).toBe("nutrition.food");
    if (f1?.kind === "nutrition.food" && f2?.kind === "nutrition.food") {
      expect(f1.version).not.toBe("v3.6");
      expect(f1.version).not.toBe(f2.version);
      expect(f1.extensions).toBeUndefined();
    }
  });

  it("supports custom required profile validators and assignment override plannedStepId resolution", () => {
    const doc = {
      format: "fitdata",
      version: "0.1.0-beta.1",
      requiredProfiles: ["clipin:profile.custom_check"],
      references: "closed",
      records: [
        {
          kind: "fitness.routine",
          id: "demo:rt-1",
          version: "1",
          name: "Base",
          sport: "fitdata:strength",
          structure: {
            kind: "steps",
            steps: [
              {
                id: "base-step",
                exercise: { opaque: "Squat" },
                targets: [
                  {
                    metric: "fitdata:repetitions",
                    target: { kind: "exact", value: 5, unit: "1" },
                  },
                ],
              },
            ],
          },
        },
        {
          kind: "fitness.assignment",
          id: "demo:asg-1",
          revision: 1,
          routine: { id: "demo:rt-1", version: "1" },
          status: "completed",
          overrideStructure: {
            kind: "steps",
            steps: [
              {
                id: "override-step",
                exercise: { opaque: "Front Squat" },
                targets: [
                  {
                    metric: "fitdata:repetitions",
                    target: { kind: "exact", value: 8, unit: "1" },
                  },
                ],
              },
            ],
          },
        },
        {
          kind: "fitness.workout",
          id: "demo:wk-1",
          revision: 1,
          routine: { id: "demo:rt-1", version: "1" },
          assignment: { id: "demo:asg-1", revision: 1 },
          sport: "fitdata:strength",
          interval: { start: "2026-11-01T08:00:00Z", durationSeconds: 1800 },
          status: "completed",
          steps: [
            {
              id: "s-1",
              plannedStepId: "override-step",
              exercise: { opaque: "Front Squat" },
              result: {
                kind: "completed",
                metrics: [
                  { metric: "fitdata:repetitions", value: 8, unit: "1" },
                ],
              },
            },
          ],
        },
      ],
    };

    const withoutHandler = validateDocument(doc);
    expect(withoutHandler.ok).toBe(false);
    const withHandler = validateDocument(doc, {
      profileValidators: {
        "clipin:profile.custom_check": () => {},
      },
    });
    expect(withHandler.ok).toBe(true);
  });
});
