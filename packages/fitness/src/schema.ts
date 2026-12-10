import {
  codeSchema,
  codingSchema,
  decimalSchema,
  definitionReferenceSchema,
  intervalSchema,
  metricAmountSchema,
  quantitySchema,
  recordEnvelopeSchema,
  referenceSchema,
  textSchema as text,
  timeSchema,
  timestampSchema,
  versionedEnvelopeSchema,
} from "@fitdata/core";
import { z } from "zod";

export const FITNESS_SCHEMA_VERSION = "0.1.0-beta.2";
export const MAX_BLOCK_DEPTH = 6;

export const targetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("exact"), ...quantitySchema.shape }),
  z.strictObject({
    kind: z.literal("range"),
    min: decimalSchema,
    max: decimalSchema,
    unit: text,
  }),
  z.strictObject({
    kind: z.literal("relative"),
    fraction: z.number().nonnegative(),
    basis: codeSchema.optional(),
    threshold: referenceSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("relative_range"),
    minFraction: z.number().nonnegative(),
    maxFraction: z.number().nonnegative(),
    basis: codeSchema.optional(),
    threshold: referenceSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("ramp"),
    start: decimalSchema,
    end: decimalSchema,
    unit: text,
    basis: codeSchema.optional(),
    threshold: referenceSchema.optional(),
    interpolation: z.enum(["linear", "step"]).optional(),
  }),
  z.strictObject({
    kind: z.literal("zone"),
    zoneId: text,
    label: text.optional(),
  }),
  z.strictObject({
    kind: z.literal("stop_condition"),
    condition: codeSchema,
    value: decimalSchema.optional(),
    unit: text.optional(),
  }),
]);

export const targetEntrySchema = z.strictObject({
  metric: codeSchema,
  target: targetSchema,
});

export const exerciseFacetsSchema = z.strictObject({
  movementPattern: codeSchema.optional(),
  equipment: z.array(codeSchema).max(20).optional(),
  anatomy: z.array(codeSchema).max(30).optional(),
  modality: codeSchema.optional(),
  laterality: z
    .enum([
      "bilateral",
      "unilateral",
      "unilateral_left",
      "unilateral_right",
      "alternating",
    ])
    .optional(),
  rangeOfMotion: codeSchema.optional(),
  grip: codeSchema.optional(),
  stance: codeSchema.optional(),
  barPosition: codeSchema.optional(),
});

export const exerciseSchema = z.strictObject({
  id: codeSchema.optional(),
  version: text.optional(),
  opaque: text.optional(),
  name: text.optional(),
  facets: exerciseFacetsSchema.optional(),
  coded: z.array(codingSchema).max(20).optional(),
});

export const loadSchema = z.strictObject({
  basis: z.enum([
    "external_total",
    "external_per_hand",
    "added",
    "assisted",
    "bodyweight_fraction",
  ]),
  amount: quantitySchema,
});

export const effortEntrySchema = z.strictObject({
  kind: z.enum(["internal", "external"]),
  method: codeSchema,
  value: decimalSchema.optional(),
  min: decimalSchema.optional(),
  max: decimalSchema.optional(),
  unit: text.optional(),
  source: z.enum(["manual", "estimated", "sensor"]).optional(),
});

export const phasePatternStepSchema = z.strictObject({
  name: codeSchema,
  durationSeconds: z.number().nonnegative().optional(),
  ratio: z.number().positive().optional(),
  qualifier: codeSchema.optional(),
});
export const phasePatternSchema = z
  .array(phasePatternStepSchema)
  .min(1)
  .max(16);

export const modifierSchema = z.strictObject({
  kind: codeSchema,
  value: z.union([decimalSchema, text]).optional(),
  unit: text.optional(),
});

export const outcomeSchema = z.strictObject({
  kind: z.enum(["score", "points", "placement", "success", "grade"]),
  value: z.union([decimalSchema, z.boolean(), text]),
  unit: text.optional(),
  attempts: z
    .strictObject({
      made: z.int().nonnegative(),
      attempted: z.int().nonnegative(),
    })
    .optional(),
  components: z
    .array(
      z.strictObject({
        name: text,
        value: decimalSchema,
        weight: decimalSchema.optional(),
      }),
    )
    .max(50)
    .optional(),
});

export const participantSchema = z.strictObject({
  ref: text,
  subjectType: z.enum(["human", "animal", "team"]).optional(),
  role: codeSchema.optional(),
});

export const sidesSchema = z.strictObject({
  count: z.int().min(1).max(4),
  restBetweenSeconds: z.number().nonnegative().optional(),
});

export const equipmentDescriptorSchema = z.strictObject({
  manufacturer: text.optional(),
  model: text.optional(),
  settings: z
    .record(text, z.union([z.string(), z.number(), z.boolean()]))
    .optional(),
  resistanceProfile: z
    .enum(["constant", "variable", "accommodating"])
    .optional(),
});

export const repDetailSchema = z.strictObject({
  velocity: quantitySchema.optional(),
  rangeOfMotion: quantitySchema.optional(),
  tempo: phasePatternSchema.optional(),
  outcome: outcomeSchema.optional(),
});

export const zoneDefinitionSchema = z.strictObject({
  id: text,
  label: text,
  min: decimalSchema.optional(),
  max: decimalSchema.optional(),
});

export const zoneSchemeSchema = z.strictObject({
  metric: codeSchema,
  unit: text,
  basis: codeSchema.optional(),
  zones: z.array(zoneDefinitionSchema).min(1).max(20),
});

export const sessionIntentSchema = z.enum([
  "train",
  "test",
  "compete",
  "recover",
  "rehab",
]);

export const plannedStepSchema = z.strictObject({
  id: text,
  exercise: exerciseSchema,
  role: codeSchema.optional(),
  targets: z.array(targetEntrySchema).min(1).max(20),
  load: loadSchema.optional(),
  sets: z.int().positive().max(100).optional(),
  restSeconds: z.number().nonnegative().optional(),
  side: z.enum(["left", "right", "bilateral"]).optional(),
  sides: sidesSchema.optional(),
  effort: z.array(effortEntrySchema).max(10).optional(),
  tempo: phasePatternSchema.optional(),
  modifiers: z.array(modifierSchema).max(20).optional(),
  descriptor: equipmentDescriptorSchema.optional(),
  notes: z.string().max(2000).optional(),
});

export const blockScoringSchema = z.strictObject({
  scheme: codeSchema,
  timeCapSeconds: z.number().positive().optional(),
  intervalSeconds: z.number().positive().optional(),
  workSeconds: z.number().positive().optional(),
  restSeconds: z.number().nonnegative().optional(),
  rounds: z.int().positive().max(1000).optional(),
});

const routineBlockBase = z.strictObject({
  id: text,
  label: text.optional(),
  phase: z.enum(["warmup", "main", "cooldown"]).optional(),
  grouping: codeSchema.optional(),
  qualities: z.array(codeSchema).max(20).optional(),
  repetitions: z.int().positive().max(1000).optional(),
  roundScheme: z.array(z.int().positive()).min(1).max(100).optional(),
  scoring: blockScoringSchema.optional(),
  steps: z.array(plannedStepSchema).max(1000).optional(),
  notes: z.string().max(2000).optional(),
});

export type RoutineBlock = z.output<typeof routineBlockBase> & {
  blocks?: RoutineBlock[];
};
export type WireRoutineBlock = z.input<typeof routineBlockBase> & {
  blocks?: WireRoutineBlock[];
};

export const routineBlockSchema: z.ZodType<RoutineBlock, WireRoutineBlock> =
  routineBlockBase.extend({
    get blocks() {
      return z.array(routineBlockSchema).max(100).optional();
    },
  });

export const routineSegmentSchema = z.strictObject({
  id: text,
  startSeconds: z.number().nonnegative(),
  endSeconds: z.number().positive(),
  label: text.optional(),
  role: codeSchema.optional(),
  blockLabel: text.optional(),
  isBlockBoundary: z.boolean().optional(),
  intervalBoundary: z.enum(["start", "end", "both"]).optional(),
  showCountdown: z.boolean().optional(),
  targets: z.array(targetEntrySchema).min(1).max(20),
});

const longText = z.string().min(1).max(2000);

export const routineCueSchema = z.strictObject({
  id: text.optional(),
  atSeconds: z.number().nonnegative(),
  endSeconds: z.number().positive().optional(),
  segmentId: text.optional(),
  title: text.optional(),
  posture: text.optional(),
  resistance: text.optional(),
  text: longText.optional(),
});

export const stepsStructureSchema = z.strictObject({
  kind: z.literal("steps"),
  steps: z.array(plannedStepSchema).min(1).max(1000),
});

export const blocksStructureSchema = z.strictObject({
  kind: z.literal("blocks"),
  blocks: z.array(routineBlockSchema).min(1).max(200),
});

export const timelineStructureSchema = z.strictObject({
  kind: z.literal("timeline"),
  durationSeconds: z.number().positive().max(31_536_000),
  segments: z.array(routineSegmentSchema).min(1).max(1000),
  cues: z.array(routineCueSchema).max(2000).optional(),
});

export const routineStructureSchema = z.discriminatedUnion("kind", [
  stepsStructureSchema,
  blocksStructureSchema,
  timelineStructureSchema,
]);

export const completedStepSchema = z.strictObject({
  kind: z.enum(["completed", "partial"]),
  metrics: z.array(metricAmountSchema).min(1).max(20),
  load: loadSchema.optional(),
  rpe: z.number().min(0).max(10).optional(),
  rir: z.number().min(0).max(10).optional(),
  effort: z.array(effortEntrySchema).max(10).optional(),
  tempo: phasePatternSchema.optional(),
  modifiers: z.array(modifierSchema).max(20).optional(),
  outcome: outcomeSchema.optional(),
  actualRestSeconds: z.number().nonnegative().optional(),
  terminatedBy: codeSchema.optional(),
});

export const performedStepSchema = z.strictObject({
  id: text,
  exercise: exerciseSchema,
  plannedStepId: text.optional(),
  blockId: text.optional(),
  role: codeSchema.optional(),
  side: z.enum(["left", "right", "bilateral"]).optional(),
  sides: sidesSchema.optional(),
  interval: intervalSchema.optional(),
  rxStatus: z.enum(["rx", "scaled"]).optional(),
  descriptor: equipmentDescriptorSchema.optional(),
  repDetail: z.array(repDetailSchema).max(500).optional(),
  notes: z.string().max(2000).optional(),
  result: z.discriminatedUnion("kind", [
    completedStepSchema,
    z.strictObject({ kind: z.literal("skipped"), reason: text }),
  ]),
});

export const workoutSegmentSchema = z.strictObject({
  kind: z.enum(["lap", "split", "length", "set"]),
  index: z.int().nonnegative(),
  interval: intervalSchema.optional(),
  elapsedSeconds: z.number().nonnegative().optional(),
  timerSeconds: z.number().nonnegative().optional(),
  metrics: z.array(metricAmountSchema).max(50).optional(),
  exercise: exerciseSchema.optional(),
  load: loadSchema.optional(),
  role: codeSchema.optional(),
});

export const workoutZoneSchema = z.strictObject({
  metric: codeSchema,
  zone: z.int().positive(),
  label: text.optional(),
  lowerBound: decimalSchema.optional(),
  upperBound: decimalSchema.optional(),
  unit: text.optional(),
  durationSeconds: z.number().nonnegative(),
});

export const fitnessRoutineSchema = z.strictObject({
  ...versionedEnvelopeSchema.shape,
  kind: z.literal("fitness.routine"),
  name: text,
  sport: codeSchema,
  disciplines: z.array(codeSchema).max(20).optional(),
  description: longText.optional(),
  level: codeSchema.optional(),
  intent: sessionIntentSchema.optional(),
  qualities: z.array(codeSchema).max(20).optional(),
  zones: zoneSchemeSchema.optional(),
  scheduled: timeSchema.optional(),
  structure: routineStructureSchema,
});

export const fitnessWorkoutSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("fitness.workout"),
  sport: codeSchema,
  disciplines: z.array(codeSchema).max(20).optional(),
  name: text.optional(),
  intent: sessionIntentSchema.optional(),
  qualities: z.array(codeSchema).max(20).optional(),
  interval: intervalSchema,
  movingSeconds: z.number().nonnegative().optional(),
  pauseIntervals: z.array(intervalSchema).max(1000).optional(),
  routine: definitionReferenceSchema.optional(),
  assignment: referenceSchema.optional(),
  status: z.enum(["in_progress", "completed", "partial", "aborted"]).optional(),
  metrics: z.array(metricAmountSchema).max(100).optional(),
  steps: z.array(performedStepSchema).max(1000).optional(),
  segments: z.array(workoutSegmentSchema).max(5000).optional(),
  zones: z.array(workoutZoneSchema).max(100).optional(),
  outcome: outcomeSchema.optional(),
  participants: z.array(participantSchema).max(100).optional(),
  sessionRpe: z.number().min(0).max(10).optional(),
  effort: z.array(effortEntrySchema).max(10).optional(),
});

export const fitnessThresholdSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("fitness.threshold"),
  metric: codeSchema,
  quantity: quantitySchema,
  effectiveAt: timestampSchema,
  method: z.enum(["tested", "estimated"]),
  basis: codeSchema.optional(),
  exercise: exerciseSchema.optional(),
  estimationFormula: codeSchema.optional(),
  estimatedFrom: z
    .strictObject({
      reps: z.int().positive(),
      load: loadSchema,
    })
    .optional(),
});

export const programPhaseSchema = z.strictObject({
  name: text,
  weekStart: z.int().positive().optional(),
  weekEnd: z.int().positive().optional(),
  goal: codeSchema.optional(),
  routines: z.array(definitionReferenceSchema).max(500).optional(),
});

export const programRoutineEntrySchema = z.strictObject({
  routine: definitionReferenceSchema,
  cycleOrder: z.int().nonnegative().optional(),
  dayOffset: z.int().nonnegative().optional(),
  label: text.optional(),
});

export const progressionRuleSchema = z.strictObject({
  rule: codeSchema,
  params: z.record(text, z.json()).optional(),
});

export const fitnessProgramSchema = z.strictObject({
  ...versionedEnvelopeSchema.shape,
  kind: z.literal("fitness.program"),
  name: text,
  description: longText.optional(),
  sport: codeSchema.optional(),
  disciplines: z.array(codeSchema).max(20).optional(),
  level: codeSchema.optional(),
  goal: codeSchema.optional(),
  qualities: z.array(codeSchema).max(20).optional(),
  routines: z.array(programRoutineEntrySchema).max(500).optional(),
  phases: z.array(programPhaseSchema).max(100).optional(),
  recurrence: z
    .strictObject({
      rule: text,
      count: z.int().positive().optional(),
    })
    .optional(),
  progression: progressionRuleSchema.optional(),
});

export const fitnessAssignmentSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("fitness.assignment"),
  routine: definitionReferenceSchema,
  program: definitionReferenceSchema.optional(),
  eligibleDate: z.iso.date().optional(),
  scheduled: timeSchema.optional(),
  status: z.enum(["pending", "started", "completed", "archived", "cancelled"]),
  reason: text.optional(),
  workout: referenceSchema.optional(),
  overrideStructure: routineStructureSchema.optional(),
});

export const fitnessSetupSchema = z.strictObject({
  setupKey: text,
  environment: z.enum([
    "anywhere",
    "home",
    "commercial_gym",
    "outdoors",
    "other",
  ]),
  accessPreset: z.enum(["bodyweight_only", "selected_equipment", "full_gym"]),
  availableEquipment: z.array(codeSchema).max(50),
  customEnvironment: text.optional(),
  customEquipment: z.array(text).max(50).optional(),
});

export const fitnessProfileSchema = z.strictObject({
  ...recordEnvelopeSchema.shape,
  kind: z.literal("fitness.profile"),
  primaryGoal: codeSchema.optional(),
  experienceLevel: codeSchema.optional(),
  preferredSessionDurationMinutes: z.number().positive().max(1440).optional(),
  primarySetupKey: text.optional(),
  setups: z.array(fitnessSetupSchema).max(20).optional(),
  preferredExercises: z.array(codeSchema).max(500).optional(),
  excludedExercises: z.array(codeSchema).max(500).optional(),
  limitations: z.array(text).max(100).optional(),
});

export const fitnessRecordSchema = z.discriminatedUnion("kind", [
  fitnessRoutineSchema,
  fitnessWorkoutSchema,
  fitnessThresholdSchema,
  fitnessProgramSchema,
  fitnessAssignmentSchema,
  fitnessProfileSchema,
]);

// A set is a step in the step-based training model, including timed holds.
export const plannedSetSchema = plannedStepSchema;
export const performedSetSchema = performedStepSchema;
export type FitnessRecord = z.output<typeof fitnessRecordSchema>;
export type WireFitnessRecord = z.input<typeof fitnessRecordSchema>;
export type FitnessRoutine = z.output<typeof fitnessRoutineSchema>;
export type FitnessWorkout = z.output<typeof fitnessWorkoutSchema>;
export type Workout = FitnessWorkout;
export type FitnessThreshold = z.output<typeof fitnessThresholdSchema>;
export type FitnessProgram = z.output<typeof fitnessProgramSchema>;
export type FitnessAssignment = z.output<typeof fitnessAssignmentSchema>;
export type FitnessProfile = z.output<typeof fitnessProfileSchema>;
export type FitnessSetup = z.output<typeof fitnessSetupSchema>;
export type Exercise = z.output<typeof exerciseSchema>;
export type FitnessTarget = z.output<typeof targetSchema>;
export type FitnessLoad = z.output<typeof loadSchema>;
export type RoutineSegment = z.output<typeof routineSegmentSchema>;
export type RoutineCue = z.output<typeof routineCueSchema>;
export type StepsStructure = z.output<typeof stepsStructureSchema>;
export type BlocksStructure = z.output<typeof blocksStructureSchema>;
export type TimelineStructure = z.output<typeof timelineStructureSchema>;
export type RoutineStructure = z.output<typeof routineStructureSchema>;
export type PlannedStep = z.output<typeof plannedStepSchema>;
export type PerformedStep = z.output<typeof performedStepSchema>;
export type WorkoutSegment = z.output<typeof workoutSegmentSchema>;
export type WorkoutZone = z.output<typeof workoutZoneSchema>;
export type ZoneDefinition = z.output<typeof zoneDefinitionSchema>;
export type ZoneScheme = z.output<typeof zoneSchemeSchema>;
export type PlannedSet = PlannedStep;
export type PerformedSet = PerformedStep;
