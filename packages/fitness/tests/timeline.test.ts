import { describe, expect, it } from "vitest";
import {
  blocksStructureSchema,
  evaluateSegmentTargetAt,
  FITNESS_LEVELS,
  FITNESS_METRICS,
  FITNESS_SPORTS,
  FITNESS_TARGET_BASES,
  getActiveCuesAt,
  getActiveSegmentAt,
  interpolateRampTarget,
  resolveTargetWithThreshold,
  resolveZoneForValue,
  stepsStructureSchema,
  type TimelineStructure,
  timelineStructureSchema,
  validateFitnessRecord,
  type ZoneScheme,
} from "../src/index.js";

const sampleTimeline: TimelineStructure = {
  kind: "timeline",
  durationSeconds: 300,
  segments: [
    {
      id: "warmup",
      startSeconds: 0,
      endSeconds: 120,
      label: "Warmup",
      targets: [
        {
          metric: FITNESS_METRICS.heart_rate,
          target: {
            kind: "ramp",
            basis: FITNESS_TARGET_BASES.max_hr,
            unit: "%",
            start: 60,
            end: 72,
            interpolation: "linear",
          },
        },
        {
          metric: FITNESS_METRICS.cadence,
          target: { kind: "range", min: 80, max: 90, unit: "/min" },
        },
      ],
    },
    {
      id: "surge",
      startSeconds: 120,
      endSeconds: 240,
      label: "Threshold Surge",
      targets: [
        {
          metric: FITNESS_METRICS.heart_rate,
          target: {
            kind: "ramp",
            basis: FITNESS_TARGET_BASES.max_hr,
            unit: "%",
            start: 85,
            end: 90,
            interpolation: "step",
          },
        },
        {
          metric: FITNESS_METRICS.power,
          target: {
            kind: "relative",
            basis: FITNESS_TARGET_BASES.ftp,
            fraction: 1.05,
          },
        },
      ],
    },
    {
      id: "cooldown",
      startSeconds: 240,
      endSeconds: 300,
      label: "Cooldown",
      targets: [
        {
          metric: FITNESS_METRICS.heart_rate,
          target: { kind: "zone", zoneId: "z1" },
        },
      ],
    },
  ],
  cues: [
    {
      id: "cue-warmup",
      atSeconds: 0,
      endSeconds: 120,
      segmentId: "warmup",
      title: "Easy Spin",
      posture: "seated",
      text: "Spin light to warm up the legs.",
    },
    {
      id: "cue-stand",
      atSeconds: 120,
      segmentId: "surge",
      title: "Out of the saddle",
      posture: "standing",
      resistance: "Heavy",
    },
    {
      id: "cue-finish",
      atSeconds: 240,
      title: "Cool down",
      posture: "recovery",
    },
  ],
};

describe("standalone structure schemas, cue IDs, and long descriptions", () => {
  it("parses steps, blocks, and timeline structures independently", () => {
    expect(timelineStructureSchema.safeParse(sampleTimeline).success).toBe(
      true,
    );
    expect(
      stepsStructureSchema.safeParse({
        kind: "steps",
        steps: [
          {
            id: "s1",
            exercise: { id: "fitdata:back_squat" },
            targets: [
              {
                metric: FITNESS_METRICS.repetitions,
                target: { kind: "exact", value: 5, unit: "1" },
              },
            ],
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      blocksStructureSchema.safeParse({
        kind: "blocks",
        blocks: [
          {
            id: "b1",
            phase: "main",
            steps: [
              {
                id: "s1",
                exercise: { opaque: "Push-up" },
                targets: [
                  {
                    metric: FITNESS_METRICS.repetitions,
                    target: { kind: "exact", value: 10, unit: "1" },
                  },
                ],
              },
            ],
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("validates unique cue IDs, rejects duplicates, and allows 2000-char descriptions and cue text", () => {
    const longCopy = "a".repeat(1200);
    const valid = validateFitnessRecord({
      kind: "fitness.routine",
      id: "example:pedalclass-climb",
      version: "1",
      name: "Climb Class",
      description: longCopy,
      sport: FITNESS_SPORTS.indoor_cycling,
      level: FITNESS_LEVELS.intermediate,
      structure: {
        ...sampleTimeline,
        cues: [
          {
            id: "c1",
            atSeconds: 0,
            segmentId: "warmup",
            text: longCopy,
          },
          {
            id: "c2",
            atSeconds: 120,
            segmentId: "surge",
            text: "Stand up and drive.",
          },
        ],
      },
    });
    expect(valid.ok).toBe(true);

    const dup = validateFitnessRecord({
      kind: "fitness.routine",
      id: "example:pedalclass-dup-cue",
      version: "1",
      name: "Duplicate Cue",
      sport: FITNESS_SPORTS.indoor_cycling,
      structure: {
        ...sampleTimeline,
        cues: [
          { id: "c1", atSeconds: 0, text: "First" },
          { id: "c1", atSeconds: 60, text: "Second" },
        ],
      },
    });
    expect(dup.ok).toBe(false);
    expect(dup.issues.map((i) => i.code)).toContain("duplicate_cue");

    const validProgram = validateFitnessRecord({
      kind: "fitness.program",
      id: "example:indoor-base",
      version: "1",
      name: "Base Block",
      description: "b".repeat(2000),
      sport: FITNESS_SPORTS.indoor_cycling,
      level: FITNESS_LEVELS.beginner,
    });
    expect(validProgram.ok).toBe(true);

    const tooLong = validateFitnessRecord({
      kind: "fitness.program",
      id: "example:too-long",
      version: "1",
      name: "Too Long",
      description: "b".repeat(2001),
    });
    expect(tooLong.ok).toBe(false);
  });
});

describe("timeline and target evaluation helpers", () => {
  it("finds active segments via binary search, including exact end boundary and gaps", () => {
    expect(getActiveSegmentAt(sampleTimeline, 0)?.id).toBe("warmup");
    expect(getActiveSegmentAt(sampleTimeline, 119.9)?.id).toBe("warmup");
    expect(getActiveSegmentAt(sampleTimeline, 120)?.id).toBe("surge");
    expect(getActiveSegmentAt(sampleTimeline, 240)?.id).toBe("cooldown");
    expect(getActiveSegmentAt(sampleTimeline, 300)?.id).toBe("cooldown");
    expect(getActiveSegmentAt(sampleTimeline, -1)).toBeUndefined();
    expect(getActiveSegmentAt(sampleTimeline, 301)).toBeUndefined();
    expect(getActiveSegmentAt(sampleTimeline, Number.NaN)).toBeUndefined();

    const [firstSeg, , thirdSeg] = sampleTimeline.segments;
    if (!firstSeg || !thirdSeg) throw new Error("Missing sample segments");
    const gapped: TimelineStructure = {
      kind: "timeline",
      durationSeconds: 300,
      segments: [firstSeg, { ...thirdSeg, startSeconds: 200, endSeconds: 280 }],
    };
    expect(getActiveSegmentAt(gapped, 150)).toBeUndefined();
    expect(getActiveSegmentAt(gapped, 300)).toBeUndefined();
  });

  it("returns active durational and point cues cleanly", () => {
    expect(
      getActiveCuesAt(sampleTimeline, 60, "warmup").map((c) => c.id),
    ).toEqual(["cue-warmup"]);
    expect(getActiveCuesAt(sampleTimeline, 120).map((c) => c.id)).toEqual([
      "cue-stand",
    ]);
    expect(
      getActiveCuesAt(sampleTimeline, 150, "surge").map((c) => c.id),
    ).toEqual(["cue-stand"]);
    expect(getActiveCuesAt(sampleTimeline, 240).map((c) => c.id)).toEqual([
      "cue-finish",
    ]);
    expect(getActiveCuesAt(sampleTimeline, 250, "cooldown")).toEqual([]);
  });

  it("interpolates linear and step ramps with clamped progress", () => {
    const linearRamp = {
      kind: "ramp" as const,
      start: 60,
      end: 80,
      unit: "%",
      basis: FITNESS_TARGET_BASES.max_hr,
      interpolation: "linear" as const,
    };
    expect(interpolateRampTarget(linearRamp, -0.5)).toBe(60);
    expect(interpolateRampTarget(linearRamp, 0)).toBe(60);
    expect(interpolateRampTarget(linearRamp, 0.5)).toBe(70);
    expect(interpolateRampTarget(linearRamp, 1)).toBe(80);
    expect(interpolateRampTarget(linearRamp, 2)).toBe(80);

    const stepRamp = { ...linearRamp, interpolation: "step" as const };
    expect(interpolateRampTarget(stepRamp, 0.9)).toBe(60);
  });

  it("evaluates segment targets across kinds", () => {
    const warmup = sampleTimeline.segments[0];
    if (!warmup) throw new Error("Missing warmup segment");
    expect(
      evaluateSegmentTargetAt(warmup, FITNESS_METRICS.heart_rate, 60),
    ).toEqual({
      kind: "ramp",
      metric: FITNESS_METRICS.heart_rate,
      value: 66,
      start: 60,
      end: 72,
      progress: 0.5,
      unit: "%",
      interpolation: "linear",
      basis: FITNESS_TARGET_BASES.max_hr,
    });
    expect(
      evaluateSegmentTargetAt(warmup, FITNESS_METRICS.cadence, 60),
    ).toEqual({
      kind: "range",
      metric: FITNESS_METRICS.cadence,
      min: 80,
      max: 90,
      unit: "/min",
    });
    expect(
      evaluateSegmentTargetAt(warmup, FITNESS_METRICS.power, 60),
    ).toBeUndefined();
  });

  it("resolves zones with half-open interior bounds, closed final bound, and open endpoints", () => {
    const scheme: ZoneScheme = {
      metric: FITNESS_METRICS.heart_rate,
      unit: "%",
      basis: FITNESS_TARGET_BASES.max_hr,
      zones: [
        { id: "z1", label: "Zone 1", min: 50, max: 60 },
        { id: "z2", label: "Zone 2", min: 60, max: 70 },
        { id: "z3", label: "Zone 3", min: 70, max: 80 },
        { id: "z4", label: "Zone 4", min: 80, max: 90 },
        { id: "z5", label: "Zone 5", min: 90, max: 100 },
      ],
    };
    expect(resolveZoneForValue(scheme, 49.9)).toBeUndefined();
    expect(resolveZoneForValue(scheme, 50)?.id).toBe("z1");
    expect(resolveZoneForValue(scheme, 60)?.id).toBe("z2");
    expect(resolveZoneForValue(scheme, 90)?.id).toBe("z5");
    expect(resolveZoneForValue(scheme, 100)?.id).toBe("z5");
    expect(resolveZoneForValue(scheme, 100.1)).toBeUndefined();

    const openScheme: ZoneScheme = {
      metric: FITNESS_METRICS.power,
      unit: "W",
      zones: [
        { id: "easy", label: "Easy", max: 150 },
        { id: "hard", label: "Hard", min: 150 },
      ],
    };
    expect(resolveZoneForValue(openScheme, 80)?.id).toBe("easy");
    expect(resolveZoneForValue(openScheme, 150)?.id).toBe("hard");
    expect(resolveZoneForValue(openScheme, 400)?.id).toBe("hard");
  });

  it("resolves relative, relative_range, and relative ramp targets against a threshold", () => {
    expect(
      resolveTargetWithThreshold(
        { kind: "relative", basis: FITNESS_TARGET_BASES.ftp, fraction: 0.9 },
        250,
      ),
    ).toEqual({ kind: "exact", value: 225 });

    expect(
      resolveTargetWithThreshold(
        {
          kind: "relative_range",
          basis: FITNESS_TARGET_BASES.ftp,
          minFraction: 0.88,
          maxFraction: 0.94,
        },
        250,
      ),
    ).toEqual({ kind: "range", min: 220, max: 235 });

    expect(
      resolveTargetWithThreshold(
        {
          kind: "ramp",
          basis: FITNESS_TARGET_BASES.max_hr,
          unit: "%",
          start: 60,
          end: 80,
          interpolation: "linear",
        },
        190,
      ),
    ).toEqual({
      kind: "ramp",
      start: 114,
      end: 152,
      interpolation: "linear",
    });

    expect(
      resolveTargetWithThreshold(
        {
          kind: "ramp",
          basis: FITNESS_TARGET_BASES.ftp,
          unit: "1",
          start: "0.7",
          end: "0.9",
          interpolation: "step",
        },
        200,
      ),
    ).toEqual({
      kind: "ramp",
      start: 140,
      end: 180,
      interpolation: "step",
    });

    expect(
      resolveTargetWithThreshold({ kind: "exact", value: 200, unit: "W" }, 250),
    ).toBeUndefined();
    expect(
      resolveTargetWithThreshold(
        { kind: "ramp", start: 150, end: 200, unit: "W" },
        250,
      ),
    ).toBeUndefined();
  });
});
