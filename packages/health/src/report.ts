import {
  createMetricValidator,
  error,
  measurementMetrics,
  type RecordReference,
  type ValidationIssue,
  validateContract,
} from "@fitdata/core";
import { z } from "zod";
import { getLabTest, type LabRegistry } from "./registry.js";
import {
  type LabResult,
  labReportSchema,
  labResultSchema,
  type Specimen,
  specimenSchema,
} from "./schema.js";
import { checkHealthRecord } from "./validate.js";

const labReportGraphSchema = z.strictObject({
  report: labReportSchema,
  specimens: z.array(specimenSchema).max(1000),
  results: z.array(labResultSchema).max(10_000),
});

/** Checks that a specimen supplies the material an identified test measures. */
export function checkLabResultSpecimen(
  result: LabResult,
  specimen: Specimen,
  path: string,
  registry: LabRegistry | undefined,
  emit: (issue: ValidationIssue) => void,
) {
  if (
    !registry ||
    result.test.kind !== "identified" ||
    specimen.type.system !== "urn:fitdata:specimen-type"
  )
    return;
  const test = getLabTest(result.test.definition, registry);
  if (!test) return;
  const materials = test.measurement.specimens
    .filter((s) => s.system === specimen.type.system)
    .map((s) => s.code);
  // A blood sample can supply the erythrocyte material used by corpuscular tests.
  const compatible =
    materials.includes(specimen.type.code) ||
    (specimen.type.code === "blood" && materials.includes("erythrocytes"));
  if (materials.length && !compatible)
    emit(
      error(
        "test_specimen",
        path,
        "The supplied specimen is incompatible with the identified test's material/system.",
      ),
    );
}

/** Validate a closed set of one lab report with its specimens and results. */
export function validateLabReportGraph(
  input: unknown,
  options: { labRegistry?: LabRegistry } = {},
) {
  const { labRegistry } = options;
  return validateContract(labReportGraphSchema, input, (graph, issues) => {
    const emit = (issue: ValidationIssue) => issues.push(issue);
    const add = (code: string, path: string, message: string) =>
      emit(error(code, path, message));
    const metrics = createMetricValidator(measurementMetrics, emit);
    const key = (reference: RecordReference) =>
      JSON.stringify([reference.id, reference.revision]);
    const records = [graph.report, ...graph.specimens, ...graph.results];
    const byKey = new Map(records.map((r) => [key(r), r]));
    if (byKey.size !== records.length)
      add(
        "duplicate_record",
        "",
        "A report graph cannot repeat a record ID/revision.",
      );
    for (const [index, record] of records.entries()) {
      if (
        record.subject !== undefined &&
        graph.report.subject !== undefined &&
        record.subject !== graph.report.subject
      )
        add(
          "report_subject",
          "",
          "All records in a report graph must have the report subject.",
        );
      const path =
        index === 0
          ? "/report"
          : index <= graph.specimens.length
            ? `/specimens/${index - 1}`
            : `/results/${index - graph.specimens.length - 1}`;
      checkHealthRecord(record, { path, emit, metrics, labRegistry });
    }
    function checkList(
      list: RecordReference[],
      path: string,
      expected: "health.lab_result" | "health.specimen",
    ) {
      for (const [i, ref] of list.entries()) {
        const target = byKey.get(key(ref));
        if (!target)
          add(
            "missing_reference",
            `${path}/${i}`,
            "The exact referenced revision is absent from the report graph.",
          );
        else if (target.kind !== expected)
          add(
            "reference_kind",
            `${path}/${i}`,
            `Expected a ${expected} reference.`,
          );
      }
      return new Set(list.map(key));
    }
    const listedResults = checkList(
      graph.report.results,
      "/report/results",
      "health.lab_result",
    );
    const listedSpecimens = checkList(
      graph.report.specimens,
      "/report/specimens",
      "health.specimen",
    );
    for (const result of graph.results)
      if (!listedResults.has(key(result)))
        add(
          "unlisted_result",
          "/results",
          "Every supplied result must be listed by the report.",
        );
    for (const specimen of graph.specimens)
      if (!listedSpecimens.has(key(specimen)))
        add(
          "unlisted_specimen",
          "/specimens",
          "Every supplied specimen must be listed by the report.",
        );
    for (const [i, panel] of (graph.report.panels ?? []).entries())
      checkList(
        panel.results,
        `/report/panels/${i}/results`,
        "health.lab_result",
      );
    for (const [index, result] of graph.results.entries()) {
      if (!result.specimen) continue;
      const at = `/results/${index}/specimen`;
      const specimen = byKey.get(key(result.specimen));
      if (!specimen) {
        add(
          "missing_specimen",
          at,
          "The referenced specimen revision is missing.",
        );
        continue;
      }
      if (specimen.kind !== "health.specimen") {
        add(
          "reference_kind",
          at,
          "The specimen reference must point to a specimen.",
        );
        continue;
      }
      checkLabResultSpecimen(result, specimen, at, labRegistry, emit);
    }
  });
}
