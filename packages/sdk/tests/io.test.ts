import { describe, expect, it } from "vitest";
import {
  parseDocument as parseDocumentCore,
  parseJsonLines as parseJsonLinesCore,
  parseJsonLinesStream as parseJsonLinesStreamCore,
  stripUndefined,
  validateDocumentCore,
} from "../src/core.js";
import {
  LIMITS,
  parseDocument,
  parseJsonLines,
  serializeDocument,
  serializeJsonLines,
  validateDocument,
} from "../src/index.js";
import { example, load } from "./helpers.js";

describe("interchange", () => {
  it.each([
    "fitness",
    "nutrition",
    "wearables",
    "history",
    "lab-result",
    "external-reference",
  ])("round trips %s through JSON and JSONL", (name) => {
    const document = example(name);
    for (const result of [
      parseDocument(serializeDocument(document)),
      parseJsonLines(serializeJsonLines(document)),
    ]) {
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value).toEqual(document);
    }
  });
  it("reports malformed JSON with a line number for JSONL", () => {
    expect(parseDocument("{")).toMatchObject({
      ok: false,
      issues: [{ code: "invalid_json" }],
    });
    expect(parseJsonLines("{}\nnot JSON")).toMatchObject({
      ok: false,
      issues: [{ path: "/lines/2" }],
    });
  });
  it("rejects oversized input before parsing", () => {
    expect(parseDocument(" ".repeat(LIMITS.bytes + 1))).toMatchObject({
      ok: false,
      issues: [{ code: "input_limit" }],
    });
  });
  it("rejects cyclic objects and excessive nesting without a stack overflow", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(validateDocument(cycle)).toMatchObject({
      ok: false,
      issues: [{ code: "cyclic_input" }],
    });
    let deep: unknown = null;
    for (let i = 0; i < 40; i++) deep = { next: deep };
    expect(validateDocument(deep)).toMatchObject({
      ok: false,
      issues: [{ code: "input_limit" }],
    });
  });
  it("does not accept unsafe object keys or non-JSON values", () => {
    expect(parseDocument('{"__proto__":{}}')).toMatchObject({
      ok: false,
      issues: [{ code: "unsafe_key" }],
    });
    expect(validateDocument({ value: Infinity }).ok).toBe(false);
    expect(validateDocument({ value: undefined }).ok).toBe(false);
  });
  it("rejects unsupported document versions while accepting 0.1.0-beta.1 wire docs", () => {
    expect(validateDocument({ ...example("fitness"), version: "1.0" }).ok).toBe(
      false,
    );
    expect(
      validateDocument({ ...example("fitness"), version: "0.1.0-beta.1" }).ok,
    ).toBe(true);
  });

  it("supports registry-free @fitdata/sdk/core I/O and stripUndefined", async () => {
    const fitness = example("fitness");
    expect(parseDocumentCore(serializeDocument(fitness)).ok).toBe(true);
    expect(parseJsonLinesCore(serializeJsonLines(fitness)).ok).toBe(true);
    const events = [];
    for await (const ev of parseJsonLinesStreamCore(
      serializeJsonLines(fitness).split("\n"),
    ))
      events.push(ev);
    expect(events.some((e) => e.kind === "error")).toBe(false);
    expect(events.at(-1)).toMatchObject({
      kind: "complete",
      recordCount: fitness.records.length,
    });

    // Core entry point does not eagerly load canonicalLabRegistry: a closed
    // clinical lab report passes under default parseDocument, while
    // parseDocumentCore fails unless caller explicitly supplies labRegistry.
    const labReportJson = JSON.stringify(
      load("examples/domains/health/complete-report.json"),
    );
    expect(parseDocument(labReportJson).ok).toBe(true);
    const coreLab = parseDocumentCore(labReportJson);
    expect(coreLab.ok).toBe(false);
    expect(coreLab.issues.map((i) => i.code)).toContain(
      "unknown_test_definition",
    );

    // stripUndefined prepares TS objects with optional undefined fields for validation.
    const withUndefined = { ...fitness, subject: undefined };
    expect(validateDocumentCore(withUndefined).ok).toBe(false);
    expect(validateDocumentCore(stripUndefined(withUndefined)).ok).toBe(true);
  });
});
