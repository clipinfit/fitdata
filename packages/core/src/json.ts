import type { ValidationIssue as Issue } from "./index.js";
export const JSON_LIMITS = { bytes: 16_777_216, depth: 32, nodes: 1_000_000 };
export const error = (code: string, path: string, message: string): Issue => ({
  code,
  path,
  message,
  severity: "error",
});
const pointer = (part: PropertyKey) =>
  String(part).replaceAll("~", "~0").replaceAll("/", "~1");

/** Check resource bounds before recursive schema validation. No coercion or stripping. */
export function inspectJson(input: unknown): Issue[] {
  let nodes = 0;
  const ancestors = new WeakSet<object>();
  function visit(
    value: unknown,
    path: string,
    depth: number,
  ): Issue | undefined {
    if (++nodes > JSON_LIMITS.nodes || depth > JSON_LIMITS.depth)
      return error(
        "input_limit",
        path,
        "JSON exceeds the node or depth limit.",
      );
    if (
      value === null ||
      typeof value === "boolean" ||
      typeof value === "string"
    )
      return;
    if (typeof value === "number" && Number.isFinite(value)) return;
    if (typeof value !== "object")
      return error("not_json", path, "Expected finite JSON values.");
    if (ancestors.has(value))
      return error("cyclic_input", path, "JSON cannot contain cycles.");
    if (
      !Array.isArray(value) &&
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
      return error("not_json", path, "Expected a plain JSON object.");
    ancestors.add(value);
    for (const [key, child] of Object.entries(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype")
        return error(
          "unsafe_key",
          `${path}/${pointer(key)}`,
          "This key is not accepted in interchange data.",
        );
      const problem = visit(child, `${path}/${pointer(key)}`, depth + 1);
      if (problem) return problem;
    }
    ancestors.delete(value);
  }
  const issue = visit(input, "", 0);
  return issue ? [issue] : [];
}

/**
 * Recursively omit plain-object properties whose value is `undefined`.
 * Preserves array indices (including invalid `undefined` elements), non-plain
 * objects, and cycles so `inspectJson` still enforces strict JSON validation.
 */
export function stripUndefined<T>(value: T): T {
  const seen = new WeakMap<object, object>();
  function clean(current: unknown): unknown {
    if (current === null || typeof current !== "object") return current;
    const existing = seen.get(current);
    if (existing !== undefined) return existing;
    if (Array.isArray(current)) {
      const out: unknown[] = new Array(current.length);
      seen.set(current, out);
      for (let i = 0; i < current.length; i++) out[i] = clean(current[i]);
      return out;
    }
    const proto = Object.getPrototypeOf(current);
    if (proto !== Object.prototype && proto !== null) return current;
    const out: Record<string, unknown> =
      proto === null ? Object.create(null) : {};
    seen.set(current, out);
    for (const [key, child] of Object.entries(current)) {
      if (child === undefined) continue;
      Object.defineProperty(out, key, {
        value: clean(child),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  return clean(value) as T;
}
