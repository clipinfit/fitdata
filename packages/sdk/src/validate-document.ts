import {
  checkCoreRecord,
  createMetricValidator,
  type DefinitionReference,
  type EntityReference,
  error,
  type ValidationIssue as Issue,
  inspectJson,
  type ValidationResult as Result,
  VERSIONED_RECORD_KINDS,
} from "@fitdata/core";
import { checkFitnessRecord, checkFitnessReferences } from "@fitdata/fitness";
import {
  checkHealthRecord,
  checkLabResultSpecimen,
  type LabRegistry,
} from "@fitdata/health";
import {
  canonicalNutrientRegistry,
  checkNutritionRecord,
  type Nutrient,
  type NutrientRegistry,
  type NutrientResolver,
  type NutrientValue,
} from "@fitdata/nutrition";
import { metrics } from "./registry.js";
import {
  documentSchema,
  type FitDataDocument,
  type FitDataRecord,
  FORMAT_VERSION,
  recordSchema,
} from "./schema.js";

export type {
  ValidationIssue as Issue,
  ValidationResult as Result,
} from "@fitdata/core";
export { error, inspectJson } from "@fitdata/core";

export const SUPPORTED_PROFILES: ReadonlySet<string> = new Set([
  "fitdata:core",
  "fitdata:health",
  "fitdata:fitness",
  "fitdata:nutrition",
  "fitdata:profile.multi_subject",
  "fitdata:profile.audit",
  "fitdata:profile.closed_graph",
]);

export const EMPTY_LAB_REGISTRY: LabRegistry = {
  kind: "health.lab_registry",
  schemaVersion: FORMAT_VERSION,
  version: FORMAT_VERSION,
  biomarkers: [],
  tests: [],
};

export type ProfileValidator = (context: {
  document: FitDataDocument;
  emit: (issue: Issue) => void;
}) => void;

export type ValidateRecordOptions = {
  labRegistry?: LabRegistry;
  nutrientRegistry?: NutrientRegistry;
};

export type ValidateDocumentOptions = {
  labRegistry?: LabRegistry;
  nutrientRegistry?: NutrientRegistry;
  profileValidators?: Readonly<Record<string, ProfileValidator>>;
};

const pointer = (part: PropertyKey) =>
  String(part).replaceAll("~", "~0").replaceAll("/", "~1");

export function entityKey(
  r: { id: string; revision: number } | { id: string; version: string },
): string {
  return "revision" in r
    ? JSON.stringify(["rev", r.id, r.revision])
    : JSON.stringify(["ver", r.id, r.version]);
}

function buildNutrientMap(registry: NutrientRegistry): Map<string, Nutrient> {
  return new Map(registry.nutrients.map((n) => [entityKey(n), n]));
}

/** Validate a single standalone FitData record without implicitly bundling the LOINC registry. */
export function validateRecordCore(
  input: unknown,
  options: ValidateRecordOptions = {},
): Result<FitDataRecord> {
  const preflight = inspectJson(input);
  if (preflight.length) return { ok: false, issues: preflight };
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: parsed.error.issues
        .slice(0, 200)
        .map((i) =>
          error(
            `shape.${i.code}`,
            `/${i.path.map(pointer).join("/")}`,
            i.message,
          ),
        ),
    };
  const r = parsed.data;
  const issues: Issue[] = [];
  let hasErrors = false;
  const emit = (issue: Issue) => {
    if (issue.severity === "error") hasErrors = true;
    if (issues.length < 200) issues.push(issue);
  };
  const metricValidator = createMetricValidator(metrics, emit);
  const nutrientMap = options.nutrientRegistry
    ? buildNutrientMap(options.nutrientRegistry)
    : undefined;
  const resolveNutrient: NutrientResolver | undefined = nutrientMap
    ? (target) => nutrientMap.get(entityKey(target))
    : undefined;
  checkRecordSemantics(
    r,
    "",
    emit,
    metricValidator,
    options.labRegistry ?? EMPTY_LAB_REGISTRY,
    resolveNutrient,
  );
  return hasErrors ? { ok: false, issues } : { ok: true, value: r, issues };
}

function checkRecordSemantics(
  r: FitDataRecord,
  p: string,
  emit: (issue: Issue) => void,
  metricValidator: ReturnType<typeof createMetricValidator>,
  labRegistry: LabRegistry,
  resolveNutrient?: NutrientResolver,
) {
  const add = (code: string, path: string, message: string) =>
    emit(error(code, path, message));
  if (
    "interval" in r &&
    !Number.isFinite(
      Date.parse(r.interval.start) + r.interval.durationSeconds * 1000,
    )
  )
    add("interval_range", `${p}/interval`, "Interval cannot be represented.");

  switch (r.kind) {
    case "core.measurement":
    case "core.series":
    case "core.summary":
    case "core.tombstone":
      checkCoreRecord(r, {
        path: p,
        emit,
        metrics: metricValidator,
        registry: metrics,
      });
      return;
    case "health.sleep":
    case "health.status":
    case "health.checkin":
    case "health.biomarker":
    case "health.lab_test":
    case "health.specimen":
    case "health.lab_result":
    case "health.lab_report":
      checkHealthRecord(r, {
        path: p,
        emit,
        metrics: metricValidator,
        labRegistry,
      });
      return;
    case "fitness.routine":
    case "fitness.workout":
    case "fitness.threshold":
    case "fitness.program":
    case "fitness.assignment":
    case "fitness.profile":
      checkFitnessRecord(r, { path: p, emit, metrics: metricValidator });
      return;
    case "nutrition.food":
    case "nutrition.nutrient":
    case "nutrition.intake":
    case "nutrition.meal":
    case "nutrition.goal":
    case "nutrition.recipe":
    case "nutrition.profile": {
      const local: Issue[] = [];
      checkNutritionRecord(r, local, metricValidator, resolveNutrient);
      for (const item of local) emit({ ...item, path: `${p}${item.path}` });
      return;
    }
    default: {
      const exhaustive: never = r;
      return exhaustive;
    }
  }
}

/** Validate a full FitData document without implicitly bundling the LOINC registry. */
export function validateDocumentCore(
  input: unknown,
  options: ValidateDocumentOptions = {},
): Result<FitDataDocument> {
  const issues = inspectJson(input);
  if (issues.length) return { ok: false, issues };
  const parsed = documentSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: parsed.error.issues
        .slice(0, 500)
        .map((i) =>
          error(
            `shape.${i.code}`,
            `/${i.path.map(pointer).join("/")}`,
            i.message,
          ),
        ),
    };
  const document = parsed.data;
  const labRegistry = options.labRegistry ?? EMPTY_LAB_REGISTRY;
  const nutrientRegistry =
    options.nutrientRegistry ?? canonicalNutrientRegistry;
  const canonicalNutrients = buildNutrientMap(nutrientRegistry);
  const customProfiles = options.profileValidators ?? {};
  let omittedIssues = 0;
  let hasErrors = false;
  const emit = (issue: Issue) => {
    if (issue.severity === "error") hasErrors = true;
    if (issues.length < 500) issues.push(issue);
    else omittedIssues++;
  };
  const add = (code: string, path: string, message: string) =>
    emit(error(code, path, message));

  for (const [idx, profile] of (document.requiredProfiles ?? []).entries()) {
    if (
      !SUPPORTED_PROFILES.has(profile) &&
      !Object.hasOwn(customProfiles, profile)
    )
      add(
        "unknown_required_profile",
        `/requiredProfiles/${idx}`,
        `Required profile ${profile} is not supported by this validator.`,
      );
  }

  const activeProfiles = new Set([
    ...(document.profiles ?? []),
    ...(document.requiredProfiles ?? []),
  ]);
  const requireMultiSubject = activeProfiles.has(
    "fitdata:profile.multi_subject",
  );
  const requireAudit = activeProfiles.has("fitdata:profile.audit");
  const requireClosedGraph = activeProfiles.has("fitdata:profile.closed_graph");
  if (requireAudit && !document.producer)
    add(
      "missing_producer",
      "/producer",
      "The audit profile requires a document producer.",
    );
  if (requireClosedGraph && document.references !== "closed")
    add(
      "closed_graph_required",
      "/references",
      "The closed_graph profile requires references to be closed.",
    );

  const effectiveSubject = (r: FitDataRecord): string | undefined => {
    if (r.kind === "core.tombstone") return undefined;
    if (r.subject !== undefined) return r.subject;
    return "revision" in r ? document.subject : undefined;
  };

  const records = new Map<string, FitDataRecord>();
  const identities = new Map<
    string,
    {
      kind: string;
      lifecycle: "revision" | "version";
      subject: string | undefined;
    }
  >();
  const external = new Set((document.externalReferences ?? []).map(entityKey));
  if (document.references === "closed" && external.size)
    add(
      "external_in_closed",
      "/externalReferences",
      "A closed document cannot declare external references.",
    );
  if (external.size !== (document.externalReferences ?? []).length)
    add(
      "duplicate_reference",
      "/externalReferences",
      "External references must be unique.",
    );

  for (const [i, r] of document.records.entries()) {
    const k = entityKey(r);
    if (records.has(k))
      add(
        "revision" in r ? "duplicate_revision" : "duplicate_version",
        `/records/${i}`,
        "revision" in r
          ? "An ID and revision pair must be unique."
          : "An ID and version pair must be unique.",
      );
    records.set(k, r);
    if (external.has(k))
      add(
        "redundant_external",
        `/records/${i}`,
        "An included record is not an external reference.",
      );
    if (r.kind !== "core.tombstone") {
      const subject = effectiveSubject(r);
      const lifecycle = "revision" in r ? "revision" : "version";
      if (lifecycle === "revision") {
        if (requireMultiSubject && subject === undefined)
          add(
            "missing_subject",
            `/records/${i}/subject`,
            "The multi_subject profile requires a subject on revisioned records.",
          );
        if (requireAudit && r.recordedAt === undefined)
          add(
            "missing_recorded_at",
            `/records/${i}/recordedAt`,
            "The audit profile requires recordedAt on revisioned records.",
          );
        if (requireAudit && r.provenance === undefined)
          add(
            "missing_provenance",
            `/records/${i}/provenance`,
            "The audit profile requires provenance on revisioned records.",
          );
      }
      const identity = identities.get(r.id);
      if (
        identity &&
        (identity.kind !== r.kind ||
          identity.lifecycle !== lifecycle ||
          (identity.subject !== undefined &&
            subject !== undefined &&
            identity.subject !== subject))
      )
        add(
          "identity_changed",
          `/records/${i}`,
          "Revisions or versions cannot change record kind, lifecycle, or subject.",
        );
      // Preserve the first known subject so an unbound middle revision cannot erase prior evidence.
      identities.set(r.id, {
        kind: identity?.kind ?? r.kind,
        lifecycle: identity?.lifecycle ?? lifecycle,
        subject: identity?.subject ?? subject,
      });
    }
  }

  for (const [i, r] of document.records.entries()) {
    if (r.kind !== "core.tombstone") continue;
    const identity = identities.get(r.id);
    if (identity?.lifecycle === "version")
      add(
        "tombstone_versioned_target",
        `/records/${i}`,
        "Tombstones apply only to revisioned records, not versioned definitions.",
      );
    if (r.targetKind !== undefined) {
      if (identity && identity.kind !== r.targetKind)
        add(
          "tombstone_kind_mismatch",
          `/records/${i}/targetKind`,
          "Tombstone targetKind disagrees with another revision of the same ID.",
        );
    }
  }

  const resolveNutrient: NutrientResolver = (target) => {
    const k = entityKey(target);
    const inDoc = records.get(k);
    if (inDoc?.kind === "nutrition.nutrient") return inDoc;
    return canonicalNutrients.get(k);
  };

  const metricValidator = createMetricValidator(metrics, emit);

  function ref(
    target: EntityReference,
    owner: FitDataRecord,
    path: string,
    expected?: FitDataRecord["kind"],
  ) {
    const k = entityKey(target);
    const found = records.get(k);
    if (!found) {
      if (!(document.references === "external" && external.has(k)))
        add(
          "missing_reference",
          path,
          "Reference must resolve or be explicitly declared external.",
        );
      return;
    }
    if (found.kind === "core.tombstone")
      add(
        "deleted_reference",
        path,
        "A data reference cannot target a deletion marker.",
      );
    if (expected && found.kind !== expected)
      add("reference_kind", path, `Expected ${expected}.`);
    const ownerSubject = effectiveSubject(owner);
    const foundSubject = effectiveSubject(found);
    if (
      ownerSubject !== undefined &&
      foundSubject !== undefined &&
      ownerSubject !== foundSubject
    )
      add("reference_subject", path, "A data reference cannot cross subjects.");
    return found;
  }

  function checkNutrientRefs(
    values: NutrientValue[],
    owner: FitDataRecord,
    path: string,
  ) {
    for (const [j, n] of values.entries()) {
      const k = entityKey(n.nutrient);
      if (records.has(k)) {
        ref(n.nutrient, owner, `${path}/${j}/nutrient`, "nutrition.nutrient");
        continue;
      }
      if (canonicalNutrients.has(k)) continue;
      if (document.references === "external" && external.has(k)) continue;
      add(
        "missing_reference",
        `${path}/${j}/nutrient`,
        "Nutrient reference must resolve to a canonical nutrient, a document nutrition.nutrient record, or an external reference.",
      );
    }
  }

  const containment = new Map<string, string[]>();
  const derivation = new Map<string, string[]>();

  for (const [i, r] of document.records.entries()) {
    const p = `/records/${i}`;
    if (r.kind === "core.tombstone") {
      checkCoreRecord(r, {
        path: p,
        emit,
        metrics: metricValidator,
        registry: metrics,
      });
      continue;
    }
    const k = entityKey(r);
    if (r.provenance?.kind === "derived") {
      r.provenance.inputs.forEach((t, j) => {
        ref(t, r, `${p}/provenance/inputs/${j}`);
      });
      derivation.set(k, r.provenance.inputs.map(entityKey));
    }
    for (const [j, l] of (r.links ?? []).entries()) {
      ref(l.target, r, `${p}/links/${j}/target`);
      if (entityKey(l.target) === k)
        add(
          "self_reference",
          `${p}/links/${j}`,
          "A record cannot link to itself.",
        );
      if (l.relation === "part_of")
        containment.set(k, [
          ...(containment.get(k) ?? []),
          entityKey(l.target),
        ]);
      if (l.relation === "derived_from")
        derivation.set(k, [...(derivation.get(k) ?? []), entityKey(l.target)]);
    }

    checkRecordSemantics(
      r,
      p,
      emit,
      metricValidator,
      labRegistry,
      resolveNutrient,
    );

    if (r.kind === "health.lab_result" && r.specimen) {
      const found = ref(r.specimen, r, `${p}/specimen`, "health.specimen");
      if (found?.kind === "health.specimen") {
        checkLabResultSpecimen(r, found, `${p}/specimen`, labRegistry, emit);
      }
    } else if (r.kind === "health.lab_report") {
      for (const [j, resRef] of r.results.entries())
        ref(resRef, r, `${p}/results/${j}`, "health.lab_result");
      for (const [j, specRef] of r.specimens.entries())
        ref(specRef, r, `${p}/specimens/${j}`, "health.specimen");
      for (const [j, panel] of (r.panels ?? []).entries()) {
        for (const [m, resRef] of panel.results.entries())
          ref(resRef, r, `${p}/panels/${j}/results/${m}`, "health.lab_result");
      }
    } else if (
      r.kind === "fitness.routine" ||
      r.kind === "fitness.workout" ||
      r.kind === "fitness.threshold" ||
      r.kind === "fitness.program" ||
      r.kind === "fitness.assignment" ||
      r.kind === "fitness.profile"
    ) {
      checkFitnessReferences(r, {
        path: p,
        emit,
        resolveRoutine: (target: DefinitionReference, path: string) => {
          const found = ref(target, r, path, "fitness.routine");
          return found?.kind === "fitness.routine" ? found : undefined;
        },
        resolveThreshold: (target, path) => {
          const found = ref(target, r, path, "fitness.threshold");
          return found?.kind === "fitness.threshold" ? found : undefined;
        },
        resolveProgram: (target, path) =>
          ref(target, r, path, "fitness.program"),
        resolveAssignment: (target, path) => {
          const found = ref(target, r, path, "fitness.assignment");
          return found?.kind === "fitness.assignment" ? found : undefined;
        },
        resolveWorkout: (target, path) =>
          ref(target, r, path, "fitness.workout"),
      });
    } else if (r.kind === "nutrition.food") {
      if (r.derivedFrom) {
        ref(r.derivedFrom, r, `${p}/derivedFrom`, "nutrition.food");
        derivation.set(k, [
          ...(derivation.get(k) ?? []),
          entityKey(r.derivedFrom),
        ]);
      }
      for (const [j, comp] of r.compositions.entries())
        checkNutrientRefs(
          comp.nutrients,
          r,
          `${p}/compositions/${j}/nutrients`,
        );
    } else if (r.kind === "nutrition.intake") {
      for (const [j, comp] of (r.capture?.components ?? []).entries())
        checkNutrientRefs(
          comp.totals,
          r,
          `${p}/capture/components/${j}/totals`,
        );
      if (r.intake.kind === "nutrients") {
        checkNutrientRefs(r.intake.totals, r, `${p}/intake/totals`);
      } else {
        if (r.intake.snapshot.derivedFrom)
          ref(
            r.intake.snapshot.derivedFrom,
            r,
            `${p}/intake/snapshot/derivedFrom`,
            "nutrition.food",
          );
        for (const [j, comp] of r.intake.snapshot.compositions.entries())
          checkNutrientRefs(
            comp.nutrients,
            r,
            `${p}/intake/snapshot/compositions/${j}/nutrients`,
          );
        if (r.intake.nutrition.kind !== "unavailable")
          checkNutrientRefs(
            r.intake.nutrition.totals,
            r,
            `${p}/intake/nutrition/totals`,
          );
      }
    } else if (r.kind === "nutrition.meal") {
      for (const [j, entryRef] of r.entries.entries())
        ref(entryRef, r, `${p}/entries/${j}`, "nutrition.intake");
    } else if (r.kind === "nutrition.recipe") {
      for (const [j, ingredient] of r.ingredients.entries()) {
        if (ingredient.food)
          ref(
            ingredient.food,
            r,
            `${p}/ingredients/${j}/food`,
            "nutrition.food",
          );
        if (ingredient.snapshot?.derivedFrom)
          ref(
            ingredient.snapshot.derivedFrom,
            r,
            `${p}/ingredients/${j}/snapshot/derivedFrom`,
            "nutrition.food",
          );
        for (const [m, comp] of (
          ingredient.snapshot?.compositions ?? []
        ).entries())
          checkNutrientRefs(
            comp.nutrients,
            r,
            `${p}/ingredients/${j}/snapshot/compositions/${m}/nutrients`,
          );
      }
      for (const [j, comp] of (r.compositions ?? []).entries())
        checkNutrientRefs(
          comp.nutrients,
          r,
          `${p}/compositions/${j}/nutrients`,
        );
    }
  }

  function checkCycles(graph: Map<string, string[]>, code: string) {
    const done = new Set<string>();
    for (const start of graph.keys()) {
      const visiting = new Set<string>();
      const stack: Array<{ id: string; exit: boolean }> = [
        { id: start, exit: false },
      ];
      while (stack.length) {
        const next = stack.pop();
        if (!next) break;
        if (next.exit) {
          visiting.delete(next.id);
          done.add(next.id);
          continue;
        }
        if (visiting.has(next.id)) {
          add(code, "/records", "Record relationships form a cycle.");
          return;
        }
        if (done.has(next.id)) continue;
        visiting.add(next.id);
        stack.push({ id: next.id, exit: true });
        for (const target of graph.get(next.id) ?? [])
          stack.push({ id: target, exit: false });
      }
    }
  }
  checkCycles(containment, "containment_cycle");
  checkCycles(derivation, "derivation_cycle");

  for (const profile of activeProfiles) {
    const validator = Object.hasOwn(customProfiles, profile)
      ? customProfiles[profile]
      : undefined;
    if (validator) validator({ document, emit });
  }

  if (omittedIssues)
    issues.push({
      code: "issues_truncated",
      path: "",
      message: `${omittedIssues} additional issues omitted.`,
      severity: "warning",
    });
  return hasErrors
    ? { ok: false, issues }
    : { ok: true, value: document, issues };
}

export { VERSIONED_RECORD_KINDS };
