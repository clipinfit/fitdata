import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { labResultSchema } from "../src/index.js";
import { validateLab } from "./helpers.js";

const load = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(`../../../examples/domains/health/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const resultRecord = () => labResultSchema.parse(load("result"));
it.each([
  "biomarker",
  "test",
  "specimen",
  "result",
  "report",
  "glucose-result",
])("validates the independent %s example", (name) => {
  expect(validateLab(load(name)).ok).toBe(true);
});
it("allows lab records without a subject", () => {
  const { subject: _subject, ...subjectFree } = resultRecord();
  expect(validateLab(subjectFree).ok).toBe(true);
});
it("preserves the reported text and inequality", () => {
  const value = resultRecord();
  expect(value.raw.value).toBe("< 0,10");
  expect(value.value).toEqual({
    kind: "quantity",
    comparator: "<",
    value: "0.10",
    unit: "mg/L",
  });
});
it("keeps source report status independent from local review", () => {
  expect(
    validateLab({
      ...resultRecord(),
      status: "final",
      review: "unreviewed",
    }).ok,
  ).toBe(true);
});
it("rejects incompatible reference-range units without guessing a conversion", () => {
  const o = resultRecord();
  const range = o.referenceRanges[0];
  if (!range) throw new Error("Missing range");
  expect(
    validateLab({
      ...o,
      referenceRanges: [{ ...range, unit: "mmol/L" }],
    }).issues.map((i) => i.code),
  ).toContain("range_unit");
});
it("rejects reversed decimal bounds without floating-point rounding", () => {
  const o = resultRecord();
  const range = o.referenceRanges[0];
  if (!range) throw new Error("Missing range");
  expect(
    validateLab({
      ...o,
      referenceRanges: [{ ...range, low: "0.10000000000000001", high: "0.1" }],
    }).issues.map((i) => i.code),
  ).toContain("reversed_range");
});
it("can retain an unresolved test label without inventing a canonical match", () => {
  expect(
    validateLab({
      ...resultRecord(),
      test: { kind: "unresolved", label: "Lab-specific marker" },
    }).ok,
  ).toBe(true);
});
it("rejects unsafe numeric results while preserving exact string values", () => {
  const o = resultRecord();
  expect(
    validateLab({
      ...o,
      value: {
        kind: "quantity",
        comparator: "=",
        value: 9007199254740992,
        unit: "mg/L",
      },
    }).issues.map((i) => i.code),
  ).toContain("unsafe_integer");
  expect(
    validateLab({
      ...o,
      value: {
        kind: "quantity",
        comparator: "=",
        value: "9007199254740993",
        unit: "mg/L",
      },
    }).ok,
  ).toBe(true);
});
