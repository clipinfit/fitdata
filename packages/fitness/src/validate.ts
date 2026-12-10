import {
  checkTimezone,
  compareDecimal,
  createMetricValidator,
  type DefinitionReference,
  error,
  inspectJson,
  type MetricRegistry,
  type MetricValidator,
  type RecordReference,
  type ValidationIssue,
  type ValidationResult,
  validateContract,
} from "@fitdata/core";
import { fitnessMetrics } from "./registry.js";
import {
  type Exercise,
  type FitnessAssignment,
  type FitnessLoad,
  type FitnessRecord,
  type FitnessRoutine,
  type FitnessTarget,
  type FitnessThreshold,
  fitnessRecordSchema,
  MAX_BLOCK_DEPTH,
  type PlannedStep,
  type RoutineBlock,
  type RoutineStructure,
} from "./schema.js";

type ReportContext = {
  path: string;
  emit: (issue: ValidationIssue) => void;
};

function collectBlockSteps(
  blocks: RoutineBlock[],
  prefix: string,
  out: Array<{ step: PlannedStep; path: string }>,
) {
  for (const [j, block] of blocks.entries()) {
    const at = `${prefix}/${j}`;
    for (const [k, step] of (block.steps ?? []).entries())
      out.push({ step, path: `${at}/steps/${k}` });
    if (block.blocks?.length)
      collectBlockSteps(block.blocks, `${at}/blocks`, out);
  }
}

function structureTargets(structure: RoutineStructure, prefix: string) {
  if (structure.kind === "steps") {
    return structure.steps.flatMap((step, j) =>
      step.targets.map((entry, k) => ({
        entry,
        path: `${prefix}/steps/${j}/targets/${k}`,
      })),
    );
  }
  if (structure.kind === "blocks") {
    const collected: Array<{ step: PlannedStep; path: string }> = [];
    collectBlockSteps(structure.blocks, `${prefix}/blocks`, collected);
    return collected.flatMap(({ step, path }) =>
      step.targets.map((entry, k) => ({
        entry,
        path: `${path}/targets/${k}`,
      })),
    );
  }
  return structure.segments.flatMap((segment, j) =>
    segment.targets.map((entry, k) => ({
      entry,
      path: `${prefix}/segments/${j}/targets/${k}`,
    })),
  );
}

function structureStepIds(structure: RoutineStructure): Set<string> {
  if (structure.kind === "steps")
    return new Set(structure.steps.map((s) => s.id));
  if (structure.kind === "timeline")
    return new Set(structure.segments.map((s) => s.id));
  const ids = new Set<string>();
  const walk = (blocks: RoutineBlock[]) => {
    for (const block of blocks) {
      for (const step of block.steps ?? []) ids.add(step.id);
      if (block.blocks?.length) walk(block.blocks);
    }
  };
  walk(structure.blocks);
  return ids;
}

/** Check domain rules after structural parsing. No document graph is needed. */
export function checkFitnessRecord(
  r: FitnessRecord,
  { path: p, emit, metrics }: ReportContext & { metrics: MetricValidator },
) {
  const add = (code: string, path: string, message: string) =>
    emit(error(code, path, message));

  function checkExercise(ex: Exercise | undefined, path: string) {
    if (!ex) return;
    if (!ex.id && !ex.opaque)
      add(
        "exercise_identity",
        path,
        "An exercise reference requires a canonical id or an opaque fallback.",
      );
  }

  function checkLoad(load: FitnessLoad | undefined, path: string) {
    if (!load) return;
    metrics.numeric(load.amount.value, path);
    if (compareDecimal(load.amount.value, 0) < 0)
      add(
        "load_negative",
        path,
        "Load magnitude cannot be negative; use the assisted basis.",
      );
    const units =
      load.basis === "bodyweight_fraction" ? ["1"] : ["kg", "[lb_av]"];
    if (!units.includes(load.amount.unit))
      add("load_unit", path, "Load unit does not match its basis.");
  }

  function checkEffort(
    entries:
      | Array<{
          value?: number | string;
          min?: number | string;
          max?: number | string;
        }>
      | undefined,
    path: string,
  ) {
    if (!entries) return;
    for (const [j, entry] of entries.entries()) {
      const at = `${path}/${j}`;
      const hasScalar = entry.value !== undefined;
      const hasRange = entry.min !== undefined || entry.max !== undefined;
      if (hasScalar === hasRange)
        add(
          "effort_shape",
          at,
          "An effort entry requires either value or min/max bounds.",
        );
      if (
        (entry.min !== undefined && entry.max === undefined) ||
        (entry.min === undefined && entry.max !== undefined)
      )
        add(
          "effort_range",
          at,
          "Effort ranges require both min and max values.",
        );
      if (
        entry.min !== undefined &&
        entry.max !== undefined &&
        compareDecimal(entry.min, entry.max) > 0
      )
        add("effort_range", at, "Effort min cannot exceed max.");
    }
  }

  function checkTargets(
    targets: Array<{ metric: string; target: FitnessTarget }>,
    path: string,
    zoneIds?: Set<string>,
  ) {
    if (new Set(targets.map((t) => t.metric)).size !== targets.length)
      add("duplicate_metric", path, "Targets must have unique metrics.");
    for (const [k, t] of targets.entries()) {
      const at = `${path}/${k}`;
      if (t.target.kind === "exact") {
        metrics.amount({ metric: t.metric, ...t.target }, at);
      } else if (t.target.kind === "range") {
        metrics.amount(
          { metric: t.metric, value: t.target.min, unit: t.target.unit },
          at,
        );
        metrics.amount(
          { metric: t.metric, value: t.target.max, unit: t.target.unit },
          at,
        );
        if (compareDecimal(t.target.min, t.target.max) > 0)
          add("target_range", at, "Minimum exceeds maximum.");
      } else if (t.target.kind === "relative") {
        if (!t.target.basis && !t.target.threshold)
          add(
            "relative_basis",
            at,
            "A relative target requires a basis code or a threshold reference.",
          );
      } else if (t.target.kind === "relative_range") {
        if (!t.target.basis && !t.target.threshold)
          add(
            "relative_basis",
            at,
            "A relative_range target requires a basis code or a threshold reference.",
          );
        if (t.target.minFraction > t.target.maxFraction)
          add("target_range", at, "Minimum fraction exceeds maximum fraction.");
      } else if (t.target.kind === "ramp") {
        if (t.target.basis || t.target.threshold) {
          metrics.numeric(t.target.start, `${at}/target/start`);
          metrics.numeric(t.target.end, `${at}/target/end`);
          if (
            compareDecimal(t.target.start, 0) < 0 ||
            compareDecimal(t.target.end, 0) < 0
          )
            add(
              "ramp_negative",
              at,
              "Relative ramp endpoints cannot be negative.",
            );
          if (t.target.unit !== "%" && t.target.unit !== "1")
            add(
              "ramp_unit",
              `${at}/target/unit`,
              "Relative ramps must use % or 1 as their unit.",
            );
        } else {
          metrics.amount(
            { metric: t.metric, value: t.target.start, unit: t.target.unit },
            at,
          );
          metrics.amount(
            { metric: t.metric, value: t.target.end, unit: t.target.unit },
            at,
          );
        }
      } else if (t.target.kind === "zone") {
        if (zoneIds && !zoneIds.has(t.target.zoneId))
          add(
            "unknown_zone",
            `${at}/target/zoneId`,
            "Zone target references a zone ID not declared in the routine zone scheme.",
          );
      }
    }
  }

  function checkPlannedStep(
    step: PlannedStep,
    at: string,
    zoneIds?: Set<string>,
  ) {
    checkExercise(step.exercise, `${at}/exercise`);
    checkLoad(step.load, `${at}/load`);
    checkTargets(step.targets, `${at}/targets`, zoneIds);
    checkEffort(step.effort, `${at}/effort`);
  }

  function checkStructure(
    structure: RoutineStructure,
    prefix: string,
    zoneIds?: Set<string>,
  ) {
    if (structure.kind === "steps") {
      const steps = structure.steps;
      if (new Set(steps.map((s) => s.id)).size !== steps.length)
        add(
          "duplicate_step",
          `${prefix}/steps`,
          "Step IDs must be unique within a routine.",
        );
      for (const [j, step] of steps.entries())
        checkPlannedStep(step, `${prefix}/steps/${j}`, zoneIds);
      return;
    }
    if (structure.kind === "blocks") {
      const seenBlocks = new Set<string>();
      const seenSteps = new Set<string>();
      const walk = (blocks: RoutineBlock[], path: string, depth: number) => {
        if (depth > MAX_BLOCK_DEPTH) {
          add(
            "block_depth",
            path,
            `Block nesting exceeds maximum depth of ${MAX_BLOCK_DEPTH}.`,
          );
          return;
        }
        for (const [j, block] of blocks.entries()) {
          const at = `${path}/${j}`;
          if (seenBlocks.has(block.id))
            add(
              "duplicate_block",
              `${at}/id`,
              "Block IDs must be unique within a routine.",
            );
          seenBlocks.add(block.id);
          if (
            block.repetitions !== undefined &&
            block.roundScheme !== undefined
          )
            add(
              "block_repeat_conflict",
              at,
              "A block cannot declare both repetitions and roundScheme.",
            );
          const hasSteps = (block.steps?.length ?? 0) > 0;
          const hasBlocks = (block.blocks?.length ?? 0) > 0;
          if (!hasSteps && !hasBlocks)
            add(
              "empty_block",
              at,
              "A block must contain at least one step or child block.",
            );
          for (const [k, step] of (block.steps ?? []).entries()) {
            const stepPath = `${at}/steps/${k}`;
            if (seenSteps.has(step.id))
              add(
                "duplicate_step",
                `${stepPath}/id`,
                "Step IDs must be unique within a routine.",
              );
            seenSteps.add(step.id);
            checkPlannedStep(step, stepPath, zoneIds);
          }
          if (block.blocks?.length)
            walk(block.blocks, `${at}/blocks`, depth + 1);
        }
      };
      walk(structure.blocks, `${prefix}/blocks`, 1);
      return;
    }
    const { durationSeconds, segments, cues } = structure;
    const segmentIds = new Set<string>();
    for (const [j, segment] of segments.entries()) {
      if (segmentIds.has(segment.id))
        add(
          "duplicate_segment",
          `${prefix}/segments/${j}`,
          "Segment IDs must be unique within a routine.",
        );
      segmentIds.add(segment.id);
    }
    let previousEnd = 0;
    for (const [j, segment] of segments.entries()) {
      const at = `${prefix}/segments/${j}`;
      if (segment.startSeconds >= segment.endSeconds)
        add(
          "segment_bounds",
          at,
          "Segment startSeconds must be less than endSeconds.",
        );
      if (segment.endSeconds > durationSeconds)
        add(
          "segment_window",
          at,
          "Segment extends beyond the routine duration.",
        );
      if (segment.startSeconds < previousEnd)
        add(
          "segment_overlap",
          at,
          "Segments must be ordered and non-overlapping.",
        );
      previousEnd = Math.max(previousEnd, segment.endSeconds);
      checkTargets(segment.targets, `${at}/targets`, zoneIds);
    }
    const seenCueIds = new Set<string>();
    for (const [j, cue] of (cues ?? []).entries()) {
      const at = `${prefix}/cues/${j}`;
      if (cue.id !== undefined) {
        if (seenCueIds.has(cue.id))
          add(
            "duplicate_cue",
            `${at}/id`,
            "Cue IDs must be unique within a routine.",
          );
        seenCueIds.add(cue.id);
      }
      if (cue.atSeconds > durationSeconds)
        add("cue_window", at, "Cue lies beyond the routine duration.");
      if (cue.endSeconds !== undefined) {
        if (cue.endSeconds <= cue.atSeconds)
          add(
            "cue_bounds",
            at,
            "Cue endSeconds must be greater than atSeconds.",
          );
        if (cue.endSeconds > durationSeconds)
          add("cue_window", at, "Cue endSeconds extends beyond duration.");
      }
      if (cue.segmentId !== undefined && !segmentIds.has(cue.segmentId))
        add(
          "cue_segment",
          `${at}/segmentId`,
          "Cue segmentId does not exist in routine segments.",
        );
      if (
        cue.title === undefined &&
        cue.posture === undefined &&
        cue.resistance === undefined &&
        cue.text === undefined
      )
        add(
          "empty_cue",
          at,
          "A cue must provide at least one of title, posture, resistance, or text.",
        );
    }
  }

  switch (r.kind) {
    case "fitness.routine": {
      if (r.scheduled?.kind === "date")
        checkTimezone(r.scheduled.timezone, `${p}/scheduled/timezone`, emit);
      let zoneIds: Set<string> | undefined;
      if (r.zones) {
        zoneIds = new Set<string>();
        for (const [j, zone] of r.zones.zones.entries()) {
          const at = `${p}/zones/zones/${j}`;
          if (zoneIds.has(zone.id))
            add("duplicate_zone", at, "Zone IDs must be unique.");
          zoneIds.add(zone.id);
          if (
            zone.min !== undefined &&
            zone.max !== undefined &&
            compareDecimal(zone.min, zone.max) > 0
          )
            add("zone_bounds", at, "Zone min cannot exceed max.");
        }
      }
      checkStructure(r.structure, `${p}/structure`, zoneIds);
      break;
    }
    case "fitness.workout": {
      if (r.metrics) metrics.amounts(r.metrics, `${p}/metrics`);
      if (
        r.movingSeconds !== undefined &&
        r.movingSeconds > r.interval.durationSeconds
      )
        add(
          "moving_time",
          `${p}/movingSeconds`,
          "Moving time exceeds elapsed time.",
        );
      checkEffort(r.effort, `${p}/effort`);
      const steps = r.steps ?? [];
      if (new Set(steps.map((s) => s.id)).size !== steps.length)
        add(
          "duplicate_step",
          `${p}/steps`,
          "Step IDs must be unique within a workout.",
        );
      for (const [j, step] of steps.entries()) {
        const at = `${p}/steps/${j}`;
        checkExercise(step.exercise, `${at}/exercise`);
        if (step.plannedStepId && !r.routine)
          add(
            "missing_routine",
            at,
            "A linked step requires a routine reference.",
          );
        if (step.result.kind !== "skipped") {
          metrics.amounts(step.result.metrics, `${at}/result/metrics`);
          checkLoad(step.result.load, `${at}/result/load`);
          checkEffort(step.result.effort, `${at}/result/effort`);
          if (
            step.result.outcome?.attempts &&
            step.result.outcome.attempts.made >
              step.result.outcome.attempts.attempted
          )
            add(
              "outcome_attempts",
              `${at}/result/outcome/attempts`,
              "Made attempts cannot exceed total attempted.",
            );
        }
      }
      for (const [j, segment] of (r.segments ?? []).entries()) {
        const at = `${p}/segments/${j}`;
        checkExercise(segment.exercise, `${at}/exercise`);
        checkLoad(segment.load, `${at}/load`);
        if (segment.metrics) metrics.amounts(segment.metrics, `${at}/metrics`);
        if (
          segment.elapsedSeconds !== undefined &&
          segment.timerSeconds !== undefined &&
          segment.timerSeconds > segment.elapsedSeconds
        )
          add(
            "segment_timer",
            at,
            "Segment timerSeconds cannot exceed elapsedSeconds.",
          );
      }
      for (const [j, zone] of (r.zones ?? []).entries()) {
        const at = `${p}/zones/${j}`;
        if (
          zone.lowerBound !== undefined &&
          zone.upperBound !== undefined &&
          compareDecimal(zone.lowerBound, zone.upperBound) > 0
        )
          add("zone_bounds", at, "Zone lowerBound cannot exceed upperBound.");
      }
      if (
        r.outcome?.attempts &&
        r.outcome.attempts.made > r.outcome.attempts.attempted
      )
        add(
          "outcome_attempts",
          `${p}/outcome/attempts`,
          "Made attempts cannot exceed total attempted.",
        );
      break;
    }
    case "fitness.threshold":
      checkExercise(r.exercise, `${p}/exercise`);
      metrics.amount({ metric: r.metric, ...r.quantity }, `${p}/quantity`);
      if (
        r.method === "tested" &&
        (r.estimationFormula !== undefined || r.estimatedFrom !== undefined)
      )
        add(
          "tested_estimation_conflict",
          p,
          "A tested threshold cannot carry estimationFormula or estimatedFrom.",
        );
      if (r.estimatedFrom)
        checkLoad(r.estimatedFrom.load, `${p}/estimatedFrom/load`);
      break;
    case "fitness.program": {
      if (r.recurrence && (r.phases?.length || r.routines?.length))
        add(
          "program_schedule_conflict",
          p,
          "A program cannot combine recurrence with explicit phases or routines.",
        );
      for (const [j, phase] of (r.phases ?? []).entries()) {
        if (
          phase.weekStart !== undefined &&
          phase.weekEnd !== undefined &&
          phase.weekStart > phase.weekEnd
        )
          add(
            "phase_bounds",
            `${p}/phases/${j}`,
            "Phase weekStart cannot exceed weekEnd.",
          );
      }
      break;
    }
    case "fitness.assignment": {
      if (r.scheduled?.kind === "date")
        checkTimezone(r.scheduled.timezone, `${p}/scheduled/timezone`, emit);
      if (r.overrideStructure)
        checkStructure(r.overrideStructure, `${p}/overrideStructure`);
      break;
    }
    case "fitness.profile": {
      if (r.setups) {
        const keys = new Set<string>();
        for (const [j, setup] of r.setups.entries()) {
          const at = `${p}/setups/${j}`;
          if (keys.has(setup.setupKey))
            add("duplicate_setup", at, "Setup keys must be unique.");
          keys.add(setup.setupKey);
          if (
            setup.accessPreset === "bodyweight_only" &&
            setup.availableEquipment.length > 0
          )
            add(
              "bodyweight_equipment",
              `${at}/availableEquipment`,
              "A bodyweight_only setup cannot list availableEquipment.",
            );
        }
        if (r.primarySetupKey && !keys.has(r.primarySetupKey))
          add(
            "missing_primary_setup",
            `${p}/primarySetupKey`,
            "primarySetupKey does not match any setup in setups.",
          );
      }
      break;
    }
    default: {
      const exhaustive: never = r;
      return exhaustive;
    }
  }
}

/** The caller resolves exact references and reports missing, deleted, wrong-kind,
 * or cross-subject targets. This function checks training relationships. */
export function checkFitnessReferences(
  r: FitnessRecord,
  {
    path: p,
    emit,
    resolveRoutine,
    resolveThreshold,
    resolveProgram,
    resolveAssignment,
    resolveWorkout,
  }: ReportContext & {
    resolveRoutine: (
      reference: DefinitionReference,
      path: string,
    ) => FitnessRoutine | undefined;
    resolveThreshold: (
      reference: RecordReference,
      path: string,
    ) => FitnessThreshold | undefined;
    resolveProgram?: (reference: DefinitionReference, path: string) => unknown;
    resolveAssignment?: (
      reference: RecordReference,
      path: string,
    ) => FitnessAssignment | undefined;
    resolveWorkout?: (reference: RecordReference, path: string) => unknown;
  },
): void {
  const checkThresholdTargets = (
    structure: RoutineStructure,
    prefix: string,
  ) => {
    for (const { entry, path } of structureTargets(structure, prefix)) {
      if (
        (entry.target.kind !== "relative" &&
          entry.target.kind !== "relative_range" &&
          entry.target.kind !== "ramp") ||
        !entry.target.threshold
      )
        continue;
      const at = `${p}${path}`;
      const threshold = resolveThreshold(entry.target.threshold, at);
      if (threshold && threshold.metric !== entry.metric)
        emit(
          error("threshold_metric", at, "Target and threshold metrics differ."),
        );
    }
  };

  if (r.kind === "fitness.routine") {
    checkThresholdTargets(r.structure, "/structure");
  } else if (r.kind === "fitness.workout") {
    const assignment =
      r.assignment && resolveAssignment
        ? resolveAssignment(r.assignment, `${p}/assignment`)
        : undefined;
    const routine = r.routine
      ? resolveRoutine(r.routine, `${p}/routine`)
      : undefined;
    if (
      assignment &&
      r.routine &&
      (assignment.routine.id !== r.routine.id ||
        assignment.routine.version !== r.routine.version)
    ) {
      emit(
        error(
          "assignment_routine_mismatch",
          `${p}/routine`,
          "Workout routine reference must match the referenced assignment's routine version.",
        ),
      );
    }
    const effectiveStructure: RoutineStructure | undefined =
      assignment?.overrideStructure ??
      routine?.structure ??
      (assignment
        ? resolveRoutine(assignment.routine, `${p}/assignment`)?.structure
        : undefined);
    const validIds = effectiveStructure
      ? structureStepIds(effectiveStructure)
      : undefined;
    for (const [j, step] of (r.steps ?? []).entries()) {
      if (step.plannedStepId && validIds && !validIds.has(step.plannedStepId))
        emit(
          error(
            "missing_planned_step",
            `${p}/steps/${j}`,
            "Planned step is absent from the effective routine or assignment override.",
          ),
        );
    }
  } else if (r.kind === "fitness.program") {
    for (const [j, entry] of (r.routines ?? []).entries())
      resolveRoutine(entry.routine, `${p}/routines/${j}/routine`);
    for (const [j, phase] of (r.phases ?? []).entries()) {
      for (const [k, routineRef] of (phase.routines ?? []).entries())
        resolveRoutine(routineRef, `${p}/phases/${j}/routines/${k}`);
    }
  } else if (r.kind === "fitness.assignment") {
    resolveRoutine(r.routine, `${p}/routine`);
    if (r.program && resolveProgram) resolveProgram(r.program, `${p}/program`);
    if (r.workout && resolveWorkout) resolveWorkout(r.workout, `${p}/workout`);
    if (r.overrideStructure)
      checkThresholdTargets(r.overrideStructure, "/overrideStructure");
  }
}

/** Validate one record. Use fitdata.validateDocument for reference integrity. */
export function validateFitnessRecord(
  input: unknown,
  options: { additionalMetrics?: MetricRegistry } = {},
): ValidationResult<FitnessRecord> {
  const preflight = inspectJson(input);
  if (preflight.length) return { ok: false, issues: preflight };
  return validateContract(fitnessRecordSchema, input, (record, issues) => {
    const emit = (issue: ValidationIssue) => issues.push(issue);
    // Additional rules cannot weaken the package's canonical metric rules.
    const metrics = createMetricValidator(
      { ...options.additionalMetrics, ...fitnessMetrics },
      emit,
    );
    checkFitnessRecord(record, { path: "", emit, metrics });
    const hasPinnedThreshold =
      (record.kind === "fitness.routine" &&
        structureTargets(record.structure, "/structure").some(
          ({ entry }) =>
            (entry.target.kind === "relative" ||
              entry.target.kind === "relative_range" ||
              entry.target.kind === "ramp") &&
            entry.target.threshold !== undefined,
        )) ||
      (record.kind === "fitness.assignment" &&
        record.overrideStructure !== undefined &&
        structureTargets(record.overrideStructure, "/overrideStructure").some(
          ({ entry }) =>
            (entry.target.kind === "relative" ||
              entry.target.kind === "relative_range" ||
              entry.target.kind === "ramp") &&
            entry.target.threshold !== undefined,
        ));
    if (
      record.links?.length ||
      record.provenance?.kind === "derived" ||
      (record.kind === "fitness.workout" &&
        (record.routine || record.assignment)) ||
      (record.kind === "fitness.program" &&
        ((record.routines?.length ?? 0) > 0 ||
          (record.phases?.some((ph) => (ph.routines?.length ?? 0) > 0) ??
            false))) ||
      record.kind === "fitness.assignment" ||
      hasPinnedThreshold
    )
      emit({
        code: "references_unchecked",
        path: "",
        severity: "warning",
        message:
          "Single-record validation does not resolve references. Validate the containing document for reference integrity.",
      });
  });
}
