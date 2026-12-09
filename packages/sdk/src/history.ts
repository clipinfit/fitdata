import type { FitDataDocument, FitDataRecord } from "./schema.js";

/** Select the highest caller-assigned revision per revisioned ID; keep versioned entities intact. */
export function currentRecords(document: FitDataDocument): FitDataRecord[] {
  const versioned: FitDataRecord[] = [];
  const latest = new Map<
    string,
    Extract<FitDataRecord, { revision: number }>
  >();
  for (const record of document.records) {
    if ("version" in record) {
      versioned.push(record);
      continue;
    }
    const previous = latest.get(record.id);
    if (!previous || record.revision > previous.revision)
      latest.set(record.id, record);
  }
  return [
    ...versioned,
    ...[...latest.values()].filter((r) => r.kind !== "core.tombstone"),
  ];
}
