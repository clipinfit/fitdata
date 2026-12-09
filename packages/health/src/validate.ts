import {
  checkTimezone,
  compareDecimal,
  createMetricValidator,
  error,
  inspectJson,
  type MetricRegistry,
  type MetricValidator,
  measurementMetrics,
  type ValidationIssue,
  type ValidationResult,
  validateContract,
} from "@fitdata/core";
import {
  checkLabTestBiomarker,
  checkLabTestDefinition,
  getLabTest,
  type LabRegistry,
} from "./registry.js";
import {
  type Checkin,
  type HealthRecord,
  type HealthStatus,
  healthRecordSchema,
  type LabReport,
  type LabResult,
  type Sleep,
} from "./schema.js";

type Emit = (issue: ValidationIssue) => void;

export type HealthCheckContext = {
  path: string;
  emit: Emit;
  metrics: MetricValidator;
  /** Required to check identified lab tests and results. */
  labRegistry?: LabRegistry;
};

function requireLabRegistry(ctx: HealthCheckContext) {
  if (!ctx.labRegistry)
    ctx.emit(
      error(
        "lab_registry_required",
        ctx.path,
        "Checking an identified lab definition requires a lab registry. Pass canonicalLabRegistry from @fitdata/health/lab-registry.",
      ),
    );
  return ctx.labRegistry;
}

function checkSleep(r: Sleep, { path: p, emit, metrics }: HealthCheckContext) {
  metrics.amounts(r.metrics, `${p}/metrics`);
  let end = 0;
  for (const [j, stage] of r.stages.entries()) {
    if (stage.offsetSeconds < end)
      emit(
        error(
          "sleep_overlap",
          `${p}/stages/${j}`,
          "Sleep stages must be ordered and non-overlapping; gaps are allowed.",
        ),
      );
    end = stage.offsetSeconds + stage.durationSeconds;
    if (end > r.interval.durationSeconds)
      emit(
        error(
          "sleep_window",
          `${p}/stages/${j}`,
          "Stage extends beyond the sleep interval.",
        ),
      );
  }
}

function checkStatus(r: HealthStatus, { path: p, emit }: HealthCheckContext) {
  if (r.start.kind === "date")
    checkTimezone(r.start.timezone, `${p}/start/timezone`, emit);
  if (r.end?.kind === "date")
    checkTimezone(r.end.timezone, `${p}/end/timezone`, emit);
  if (!r.end) return;
  if (
    r.start.kind === "instant" &&
    r.end.kind === "instant" &&
    Date.parse(r.end.at) < Date.parse(r.start.at)
  )
    emit(
      error("status_bounds", `${p}/end`, "Status end cannot precede start."),
    );
  if (
    r.start.kind === "date" &&
    r.end.kind === "date" &&
    r.end.date < r.start.date
  )
    emit(
      error(
        "status_bounds",
        `${p}/end`,
        "Status end date cannot precede start date.",
      ),
    );
}

function checkCheckin(r: Checkin, { path: p, emit }: HealthCheckContext) {
  if (r.time.kind === "date")
    checkTimezone(r.time.timezone, `${p}/time/timezone`, emit);
  const seenItems = new Set<string>();
  for (const [j, response] of r.responses.entries()) {
    const at = `${p}/responses/${j}`;
    if (seenItems.has(response.item))
      emit(
        error(
          "duplicate_checkin_item",
          at,
          "A check-in cannot repeat the same item code.",
        ),
      );
    seenItems.add(response.item);
    if (response.value.kind !== "scale") continue;
    const { min, max, value } = response.value;
    if (min >= max)
      emit(
        error(
          "scale_bounds",
          `${at}/value`,
          "Scale minimum must be less than maximum.",
        ),
      );
    else if (value < min || value > max)
      emit(
        error(
          "scale_range",
          `${at}/value/value`,
          "Scale value must lie within [min, max].",
        ),
      );
  }
  if (!r.score) return;
  const { score } = r;
  if (
    score.min !== undefined &&
    score.max !== undefined &&
    score.min >= score.max
  )
    emit(
      error(
        "score_bounds",
        `${p}/score`,
        "Score minimum must be less than maximum.",
      ),
    );
  if (
    (score.min !== undefined && score.value < score.min) ||
    (score.max !== undefined && score.value > score.max)
  )
    emit(
      error(
        "score_range",
        `${p}/score/value`,
        "Score value lies outside its declared range.",
      ),
    );
  if (
    score.answeredCount !== undefined &&
    score.answeredCount > r.responses.length
  )
    emit(
      error(
        "score_count",
        `${p}/score/answeredCount`,
        "Answered count cannot exceed supplied responses.",
      ),
    );
}

function checkLabResult(r: LabResult, ctx: HealthCheckContext) {
  const { path: p, emit } = ctx;
  if (r.collected.kind === "date")
    checkTimezone(r.collected.timezone, `${p}/collected/timezone`, emit);
  if (r.test.kind === "identified") {
    const registry = requireLabRegistry(ctx);
    const definition = registry && getLabTest(r.test.definition, registry);
    if (registry && !definition)
      emit(
        error(
          "unknown_test_definition",
          `${p}/test/definition`,
          "The exact test definition version is not available in the supplied registry.",
        ),
      );
    else if (definition && r.value.kind !== "absent") {
      if (!definition.resultKinds.includes(r.value.kind))
        emit(
          error(
            "test_value_kind",
            `${p}/value/kind`,
            "The value kind is not supported by this test definition.",
          ),
        );
      if (
        r.value.kind === "quantity" &&
        !definition.supportedUnits.includes(r.value.unit)
      )
        emit(
          error(
            "test_unit",
            `${p}/value/unit`,
            "The unit is not in the reviewed subset for this test definition. Supply a supported unit or retain the test as unresolved.",
          ),
        );
    }
  }
  const precision = (value: number | string | undefined, at: string) => {
    if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      !Number.isSafeInteger(value)
    )
      emit(
        error(
          "unsafe_integer",
          at,
          "Use a decimal string to preserve large integer digits.",
        ),
      );
  };
  if (r.value.kind === "quantity") precision(r.value.value, `${p}/value/value`);
  for (const [i, range] of r.referenceRanges.entries()) {
    const at = `${p}/referenceRanges/${i}`;
    if (
      typeof range.applicability === "object" &&
      range.applicability.ageMinYears !== undefined &&
      range.applicability.ageMaxYears !== undefined &&
      range.applicability.ageMinYears > range.applicability.ageMaxYears
    )
      emit(
        error(
          "applicability_age_bounds",
          `${at}/applicability`,
          "Applicability ageMinYears cannot exceed ageMaxYears.",
        ),
      );
    if (range.kind !== "numeric") continue;
    precision(range.low, `${at}/low`);
    precision(range.high, `${at}/high`);
    if (
      (range.low === undefined && range.lowInclusive !== undefined) ||
      (range.high === undefined && range.highInclusive !== undefined)
    )
      emit(
        error(
          "range_bound_flag",
          at,
          "Inclusivity can only be specified for a present bound.",
        ),
      );
    if (
      range.low !== undefined &&
      range.high !== undefined &&
      compareDecimal(range.low, range.high) === 0 &&
      (range.lowInclusive === false || range.highInclusive === false)
    )
      emit(
        error(
          "empty_range",
          at,
          "Equal bounds with an exclusive endpoint describe an empty range.",
        ),
      );
    if (range.low === undefined && range.high === undefined)
      emit(
        error(
          "empty_range",
          at,
          "A numeric reference range requires at least one bound.",
        ),
      );
    if (
      range.low !== undefined &&
      range.high !== undefined &&
      compareDecimal(range.low, range.high) > 0
    )
      emit(
        error(
          "reversed_range",
          at,
          "The lower bound cannot exceed the upper bound.",
        ),
      );
    if (r.value.kind === "quantity" && r.value.unit !== range.unit)
      emit(
        error(
          "range_unit",
          `${at}/unit`,
          "Supply ranges in the result unit after an explicit documented conversion.",
        ),
      );
  }
}

function checkLabReport(r: LabReport, { path: p, emit }: HealthCheckContext) {
  if (r.issued?.kind === "date")
    checkTimezone(r.issued.timezone, `${p}/issued/timezone`, emit);
  if (r.received?.kind === "date")
    checkTimezone(r.received.timezone, `${p}/received/timezone`, emit);
  const key = (reference: { id: string; revision: number }) =>
    JSON.stringify([reference.id, reference.revision]);
  const unique = (list: { id: string; revision: number }[], at: string) => {
    if (new Set(list.map(key)).size !== list.length)
      emit(
        error(
          "duplicate_reference",
          at,
          "A reference list cannot repeat an ID/revision.",
        ),
      );
  };
  const listedResults = new Set(r.results.map(key));
  unique(r.results, `${p}/results`);
  unique(r.specimens, `${p}/specimens`);
  const panels = r.panels ?? [];
  if (new Set(panels.map((panel) => panel.id)).size !== panels.length)
    emit(
      error(
        "duplicate_panel",
        `${p}/panels`,
        "Panel IDs must be unique within a report.",
      ),
    );
  for (const [i, panel] of panels.entries()) {
    unique(panel.results, `${p}/panels/${i}/results`);
    if (panel.results.some((ref) => !listedResults.has(key(ref))))
      emit(
        error(
          "panel_membership",
          `${p}/panels/${i}/results`,
          "Panel members must be listed in the same report.",
        ),
      );
  }
}

/** Runs semantic checks on a structurally valid health record. */
export function checkHealthRecord(r: HealthRecord, ctx: HealthCheckContext) {
  const { path: p, emit } = ctx;
  switch (r.kind) {
    case "health.sleep":
      return checkSleep(r, ctx);
    case "health.status":
      return checkStatus(r, ctx);
    case "health.checkin":
      return checkCheckin(r, ctx);
    case "health.biomarker":
      return;
    case "health.lab_test": {
      checkLabTestDefinition(r, p, emit);
      const registry = requireLabRegistry(ctx);
      if (registry) checkLabTestBiomarker(r, registry, p, emit);
      return;
    }
    case "health.specimen":
      if (r.collected.kind === "date")
        checkTimezone(r.collected.timezone, `${p}/collected/timezone`, emit);
      return;
    case "health.lab_result":
      return checkLabResult(r, ctx);
    case "health.lab_report":
      return checkLabReport(r, ctx);
    default: {
      const exhaustive: never = r;
      return exhaustive;
    }
  }
}

export function validateHealthRecord(
  input: unknown,
  options: {
    labRegistry?: LabRegistry;
    additionalMetrics?: MetricRegistry;
  } = {},
): ValidationResult<HealthRecord> {
  const preflight = inspectJson(input);
  if (preflight.length) return { ok: false, issues: preflight };
  return validateContract(healthRecordSchema, input, (record, issues) => {
    const emit = (issue: ValidationIssue) => issues.push(issue);
    const metrics = createMetricValidator(
      { ...options.additionalMetrics, ...measurementMetrics },
      emit,
    );
    checkHealthRecord(record, {
      path: "",
      emit,
      metrics,
      labRegistry: options.labRegistry,
    });
  });
}
