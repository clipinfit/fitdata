import { describe, expect, it } from "vitest";
import { validateFitnessRecord } from "../src/index.js";

const codes = (input: unknown) =>
  validateFitnessRecord(input).issues.map((i) => i.code);

describe("advanced fitness contracts", () => {
  it("validates nested blocks (HYROX, circuits, rep ladders) and rejects conflicts/depth", () => {
    const fran = {
      kind: "fitness.routine",
      id: "example:fran",
      version: "1",
      name: "Fran 21-15-9",
      sport: "fitdata:functional_fitness",
      intent: "compete",
      qualities: ["fitdata:anaerobic_capacity"],
      structure: {
        kind: "blocks",
        blocks: [
          {
            id: "main",
            phase: "main",
            grouping: "fitdata:circuit",
            roundScheme: [21, 15, 9],
            scoring: { scheme: "fitdata:for_time", timeCapSeconds: 600 },
            steps: [
              {
                id: "thruster",
                exercise: {
                  id: "example:barbell_thruster",
                  name: "Barbell Thruster",
                  facets: {
                    movementPattern: "fitdata:squat",
                    equipment: ["fitdata:barbell"],
                    laterality: "bilateral",
                  },
                },
                targets: [
                  {
                    metric: "fitdata:repetitions",
                    target: { kind: "exact", value: 21, unit: "1" },
                  },
                ],
                load: {
                  basis: "external_total",
                  amount: { value: 43, unit: "kg" },
                },
              },
              {
                id: "pullup",
                exercise: { opaque: "Kipping Pull-Up" },
                targets: [
                  {
                    metric: "fitdata:repetitions",
                    target: {
                      kind: "stop_condition",
                      condition: "fitdata:to_failure",
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    };
    expect(validateFitnessRecord(fran).ok).toBe(true);

    expect(
      codes({
        ...fran,
        structure: {
          kind: "blocks",
          blocks: [
            {
              ...fran.structure.blocks[0],
              repetitions: 3,
              roundScheme: [21, 15, 9],
            },
          ],
        },
      }),
    ).toContain("block_repeat_conflict");

    // Build depth 7 (> MAX_BLOCK_DEPTH = 6)
    type BlockNode = { id: string; blocks?: BlockNode[]; steps?: unknown[] };
    let node: BlockNode = {
      id: "leaf",
      steps: fran.structure.blocks[0]?.steps,
    };
    for (let i = 6; i >= 1; i--) {
      node = { id: `b-${i}`, blocks: [node] };
    }
    expect(
      codes({ ...fran, structure: { kind: "blocks", blocks: [node] } }),
    ).toContain("block_depth");
  });

  it("validates Pedalclass-style timeline with zoneConfig, relative_range, and segment-linked cues", () => {
    const ride = {
      kind: "fitness.routine",
      id: "pedalclass:sweet-spot-45",
      version: "1",
      name: "Sweet Spot Climb 45",
      sport: "fitdata:indoor_cycling",
      level: "fitdata:intermediate",
      intent: "train",
      qualities: ["fitdata:aerobic_threshold"],
      zones: {
        metric: "fitdata:heart_rate",
        unit: "%",
        basis: "fitdata:max_hr",
        zones: [
          { id: "z2", label: "Endurance", min: 65, max: 75 },
          { id: "z4", label: "Threshold", min: 85, max: 92 },
        ],
      },
      structure: {
        kind: "timeline",
        durationSeconds: 1200,
        segments: [
          {
            id: "warmup",
            startSeconds: 0,
            endSeconds: 300,
            label: "Warmup",
            blockLabel: "Warmup",
            isBlockBoundary: true,
            targets: [
              {
                metric: "fitdata:heart_rate",
                target: { kind: "zone", zoneId: "z2", label: "Endurance" },
              },
            ],
          },
          {
            id: "ss-1",
            startSeconds: 300,
            endSeconds: 1200,
            label: "Sweet Spot",
            blockLabel: "Main Block",
            isBlockBoundary: true,
            intervalBoundary: "both",
            showCountdown: true,
            targets: [
              {
                metric: "fitdata:power",
                target: {
                  kind: "relative_range",
                  minFraction: 0.88,
                  maxFraction: 0.94,
                  basis: "fitdata:ftp",
                },
              },
              {
                metric: "fitdata:heart_rate",
                target: {
                  kind: "ramp",
                  start: 75,
                  end: 90,
                  unit: "%",
                  basis: "fitdata:max_hr",
                  interpolation: "linear",
                },
              },
            ],
          },
        ],
        cues: [
          {
            atSeconds: 300,
            endSeconds: 600,
            segmentId: "ss-1",
            title: "Settle into climb",
            posture: "seated",
            resistance: "medium-high",
            text: "Keep cadence smooth at 85 rpm.",
          },
        ],
      },
    };
    expect(validateFitnessRecord(ride).ok).toBe(true);

    expect(
      codes({
        ...ride,
        structure: {
          ...ride.structure,
          cues: [{ atSeconds: 300, segmentId: "missing", text: "Invalid ref" }],
        },
      }),
    ).toContain("cue_segment");

    expect(
      codes({
        ...ride,
        structure: {
          ...ride.structure,
          segments: [
            {
              ...ride.structure.segments[0],
              targets: [
                {
                  metric: "fitdata:heart_rate",
                  target: { kind: "zone", zoneId: "z99" },
                },
              ],
            },
          ],
        },
      }),
    ).toContain("unknown_zone");
  });

  it("validates wearable workout segments, time-in-zone, outcome, effort, and repDetail", () => {
    const workout = {
      kind: "fitness.workout",
      id: "example:garmin-run-1",
      revision: 1,
      sport: "fitdata:running",
      intent: "train",
      status: "completed",
      interval: { start: "2026-11-01T07:00:00Z", durationSeconds: 2400 },
      movingSeconds: 2350,
      pauseIntervals: [{ start: "2026-11-01T07:20:00Z", durationSeconds: 50 }],
      metrics: [
        { metric: "fitdata:distance", value: 8000, unit: "m" },
        { metric: "fitdata:heart_rate_mean", value: 152, unit: "/min" },
      ],
      segments: [
        {
          kind: "lap",
          index: 0,
          elapsedSeconds: 300,
          timerSeconds: 298,
          metrics: [
            { metric: "fitdata:distance", value: 1000, unit: "m" },
            { metric: "fitdata:heart_rate_mean", value: 148, unit: "/min" },
          ],
        },
      ],
      zones: [
        {
          metric: "fitdata:heart_rate",
          zone: 2,
          label: "Aerobic",
          lowerBound: 135,
          upperBound: 152,
          unit: "/min",
          durationSeconds: 1800,
        },
      ],
      effort: [
        {
          kind: "external",
          method: "fitdata:tss",
          value: 54,
          source: "estimated",
        },
      ],
    };
    expect(validateFitnessRecord(workout).ok).toBe(true);
  });

  it("validates program, assignment, profile, and tested threshold conflicts", () => {
    const program = validateFitnessRecord({
      kind: "fitness.program",
      id: "example:hypertrophy-8w",
      version: "1",
      name: "8-Week Upper/Lower",
      phases: [
        {
          name: "Accumulation",
          weekStart: 1,
          weekEnd: 4,
          routines: [{ id: "example:upper-a", version: "1" }],
        },
      ],
      progression: {
        rule: "fitdata:double_progression",
        params: { incKg: 2.5 },
      },
    });
    expect(program.ok).toBe(true);

    const assignment = validateFitnessRecord({
      kind: "fitness.assignment",
      id: "example:assign-1",
      revision: 1,
      routine: { id: "example:upper-a", version: "1" },
      eligibleDate: "2026-11-02",
      status: "pending",
      reason: "Coach adjusted top-set volume for deload week.",
      provenance: {
        kind: "manual",
        actor: "human_coach",
        source: { provider: "clipin" },
      },
    });
    expect(assignment.ok).toBe(true);

    const profile = validateFitnessRecord({
      kind: "fitness.profile",
      id: "example:profile-1",
      revision: 1,
      primaryGoal: "fitdata:muscle_gain",
      experienceLevel: "fitdata:intermediate",
      preferredSessionDurationMinutes: 45,
      primarySetupKey: "home",
      setups: [
        {
          setupKey: "home",
          environment: "home",
          accessPreset: "selected_equipment",
          availableEquipment: ["fitdata:dumbbells", "fitdata:bench"],
        },
      ],
    });
    expect(profile.ok).toBe(true);

    expect(
      codes({
        kind: "fitness.profile",
        id: "example:profile-bad",
        revision: 1,
        primarySetupKey: "missing",
        setups: [
          {
            setupKey: "bw",
            environment: "anywhere",
            accessPreset: "bodyweight_only",
            availableEquipment: ["fitdata:barbell"],
          },
        ],
      }),
    ).toEqual(
      expect.arrayContaining(["bodyweight_equipment", "missing_primary_setup"]),
    );

    expect(
      codes({
        kind: "fitness.threshold",
        id: "example:ftp-bad",
        revision: 1,
        metric: "fitdata:power",
        quantity: { value: 260, unit: "W" },
        effectiveAt: "2026-11-01T08:00:00Z",
        method: "tested",
        estimationFormula: "fitdata:epley",
      }),
    ).toContain("tested_estimation_conflict");
  });
});
