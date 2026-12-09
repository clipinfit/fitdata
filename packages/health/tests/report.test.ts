import { readFileSync } from "node:fs";
import { recordIdSchema } from "@fitdata/core";
import { expect, it } from "vitest";
import { z } from "zod";
import { healthRecordSchema } from "../src/index.js";
import { validateReport } from "./helpers.js";

function example() {
  const doc = JSON.parse(
    readFileSync(
      new URL(
        "../../../examples/domains/health/complete-report.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { records: unknown[] };
  const records = z.array(healthRecordSchema).parse(doc.records);
  const report = records.find(
    (r): r is Extract<typeof r, { kind: "health.lab_report" }> =>
      r.kind === "health.lab_report",
  );
  const specimens = records.filter(
    (r): r is Extract<typeof r, { kind: "health.specimen" }> =>
      r.kind === "health.specimen",
  );
  const results = records.filter(
    (r): r is Extract<typeof r, { kind: "health.lab_result" }> =>
      r.kind === "health.lab_result",
  );
  if (!report) throw new Error("Missing report");
  return { report, specimens, results };
}
it("validates a complete multi-panel blood and urine report", () => {
  const result = validateReport(example());
  expect(result.ok, JSON.stringify(result.issues)).toBe(true);
  if (!result.ok) return;
  expect(result.value.report.panels).toHaveLength(8);
  expect(result.value.specimens).toHaveLength(3);
  expect(result.value.results).toHaveLength(22);
});
it("preserves missing, negative, below-limit, and range-free results distinctly", () => {
  const result = validateReport(example());
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  const values = new Map<string, (typeof result.value.results)[number]>(
    result.value.results.map((o) => [o.id, o]),
  );
  expect(values.get("example:vitamin-b12")?.value).toEqual({
    kind: "absent",
    reason: "fitdata:insufficient_sample",
  });
  expect(values.get("example:folate")?.raw.value).toBe("");
  expect(values.get("example:folate")?.value).toEqual({
    kind: "absent",
    reason: "fitdata:not_reported",
  });
  expect(values.get("example:urine-glucose")?.value.kind).toBe("category");
  expect(values.get("example:crp")?.value).toEqual({
    kind: "quantity",
    comparator: "<",
    value: "0.10",
    unit: "mg/L",
  });
  expect(values.get("example:ldl")?.referenceRanges).toEqual([]);
});
it("retains laboratory-specific ranges and explicit strict bounds", () => {
  const graph = example();
  const hdl = graph.results.find((o) => o.id === "example:hdl");
  expect(hdl?.referenceRanges[0]).toMatchObject({
    low: "40",
    lowInclusive: false,
    source: { system: "example:laboratory" },
  });
  const changed = structuredClone(graph);
  const range = changed.results[0]?.referenceRanges[0];
  if (range?.kind !== "numeric") throw new Error("Missing range");
  range.high = "17.8";
  expect(validateReport(changed).ok).toBe(true);
  expect(example().results[0]?.referenceRanges[0]).not.toEqual(range);
});
it("accepts date-only report dates without an invented midnight", () => {
  const graph = example();
  graph.report.issued = { kind: "date", date: "2026-11-01" };
  expect(validateReport(graph).ok).toBe(true);
});
it("rejects missing result references and wrong revisions", () => {
  const graph = example();
  graph.results.pop();
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "missing_reference",
  );
  const original = example();
  const ref = original.report.results[0];
  if (!ref) throw new Error("Missing reference");
  ref.revision = 2;
  expect(validateReport(original).issues.map((i) => i.code)).toContain(
    "missing_reference",
  );
});
it("rejects cross-subject records and unlisted results", () => {
  const graph = example();
  const first = graph.results[0];
  if (!first) throw new Error("Missing result");
  const changed = {
    ...graph,
    results: [
      { ...first, subject: "example:other-person" },
      ...graph.results.slice(1),
    ],
  };
  expect(validateReport(changed).issues.map((i) => i.code)).toContain(
    "report_subject",
  );
  graph.report.results.shift();
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "unlisted_result",
  );
});
it("rejects missing and wrong-kind specimen references", () => {
  const graph = example();
  const first = graph.results[0];
  if (!first) throw new Error("Missing result");
  first.specimen = { id: first.id, revision: 1 };
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "reference_kind",
  );
  graph.specimens = [];
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "missing_specimen",
  );
});
it("rejects a serum-only test on a urine specimen", () => {
  const graph = example();
  const result = graph.results.find((o) => o.id === "example:creatinine");
  const specimen = graph.specimens.find((s) => s.type.code === "urine");
  if (!result || !specimen) throw new Error("Missing fixture");
  result.specimen = { id: specimen.id, revision: specimen.revision };
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "test_specimen",
  );
});
it("accepts a blood specimen for an erythrocyte corpuscular index", () => {
  const graph = example();
  const mcv = graph.results.find((o) => o.id === "example:mcv");
  if (!mcv) throw new Error("Missing MCV");
  expect(mcv.specimen?.id).toBe("example:specimen-blood");
  expect(validateReport(graph).ok).toBe(true);
});
it("rejects duplicate panel IDs, duplicate members, and unrelated panel members", () => {
  const graph = example();
  const panel = graph.report.panels?.[0];
  if (!panel) throw new Error("Missing panel");
  graph.report.panels?.push(structuredClone(panel));
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "duplicate_panel",
  );
  const ref = panel.results[0];
  if (!ref) throw new Error("Missing panel member");
  panel.results.push(ref);
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "duplicate_reference",
  );
  panel.results.push({
    id: recordIdSchema.parse("example:unknown"),
    revision: 1,
  });
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "panel_membership",
  );
});
it("rejects duplicate records and unlisted specimens", () => {
  const graph = example();
  const first = graph.results[0];
  if (!first) throw new Error("Missing result");
  graph.results.push(first);
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "duplicate_record",
  );
  graph.report.specimens.shift();
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "unlisted_specimen",
  );
});
it("rejects inclusivity flags without bounds and impossible open equal bounds", () => {
  const graph = example();
  const range = graph.results[0]?.referenceRanges[0];
  if (range?.kind !== "numeric") throw new Error("Missing range");
  delete range.low;
  range.lowInclusive = false;
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "range_bound_flag",
  );
  range.low = range.high;
  expect(validateReport(graph).issues.map((i) => i.code)).toContain(
    "empty_range",
  );
});
