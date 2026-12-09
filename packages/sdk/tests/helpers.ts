import { readFileSync } from "node:fs";
import { documentSchema, type FitDataRecord } from "../src/schema.js";
export function load(path: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(
        path.startsWith("examples/") ? `../../../${path}` : `../${path}`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
}
export function example(name: string) {
  return documentSchema.parse(load(`examples/${name}.json`));
}
export function findRecord<K extends FitDataRecord["kind"]>(
  records: FitDataRecord[],
  kind: K,
) {
  const record = records.find(
    (r): r is Extract<FitDataRecord, { kind: K }> => r.kind === kind,
  );
  if (!record) throw new Error(`Fixture lacks ${kind}`);
  return record;
}
export const context = {
  subject: "test:athlete",
  importedAt: "2026-11-01T10:00:00Z",
  revision: 1,
  mode: "strict",
} satisfies import("../src/mappers/shared.js").MappingContext;
