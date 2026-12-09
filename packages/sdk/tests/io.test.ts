import { describe, expect, it } from "vitest";
import {
  LIMITS,
  parseDocument,
  parseJsonLines,
  serializeDocument,
  serializeJsonLines,
  validateDocument,
} from "../src/index.js";
import { example } from "./helpers.js";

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
  it("rejects unsupported document versions", () => {
    expect(validateDocument({ ...example("fitness"), version: "1.0" }).ok).toBe(
      false,
    );
  });
});
