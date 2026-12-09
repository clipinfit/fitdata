import { documentHeader, type WireRecord } from "../schema.js";
import {
  error,
  type Issue,
  validateDocumentCore,
} from "../validate-document.js";
import {
  type MappingContext,
  type MappingResult,
  mapperVersion,
  namespacedId,
} from "./shared.js";

/** RFC-4180 compliant CSV parser with bounded size. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function parseOptionalNumber(raw: string | undefined): number | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

function parseHevyTimestamp(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed.endsWith("Z") ? trimmed : `${trimmed} UTC`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

function parseDurationToSeconds(raw: string | undefined): number {
  if (!raw) return 0;
  let total = 0;
  const h = /(\d+)\s*h/i.exec(raw);
  const m = /(\d+)\s*m/i.exec(raw);
  const s = /(\d+)\s*s/i.exec(raw);
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  if (s) total += Number(s[1]);
  if (total > 0) return total;
  const numeric = Number(raw.trim());
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : 0;
}

/** Import Hevy CSV workout exports into FitData fitness.workout records. */
export function mapHevyCsv(
  csvText: string,
  context: MappingContext,
): MappingResult {
  const issues: Issue[] = [];
  if (typeof csvText !== "string" || !csvText.trim()) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [error("invalid_csv", "", "Expected non-empty Hevy CSV text.")],
      },
    };
  }
  const rows = parseCsv(csvText);
  const [headerRow, ...dataRows] = rows;
  if (!headerRow || !dataRows.length) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [
          error(
            "invalid_csv",
            "",
            "Hevy CSV requires a header and at least one row.",
          ),
        ],
      },
    };
  }
  const col = new Map(headerRow.map((h, i) => [h.trim().toLowerCase(), i]));
  const get = (r: string[], name: string) => {
    const idx = col.get(name);
    return idx !== undefined ? (r[idx] ?? "") : "";
  };

  type Group = {
    key: string;
    title: string;
    startIso: string;
    endIso: string;
    steps: NonNullable<
      Extract<WireRecord, { kind: "fitness.workout" }>["steps"]
    >;
  };
  const groups = new Map<string, Group>();
  let rejectedRows = 0;

  for (const [idx, row] of dataRows.entries()) {
    const title = get(row, "title").trim() || "Hevy Workout";
    const startRaw = get(row, "start_time");
    const endRaw = get(row, "end_time");
    const exercise = get(row, "exercise_title").trim();
    const startIso = parseHevyTimestamp(startRaw);
    const endIso = parseHevyTimestamp(endRaw) ?? startIso;
    if (!startIso || !endIso || !exercise) {
      rejectedRows++;
      issues.push(
        error(
          "invalid_row",
          `/rows/${idx + 1}`,
          "Hevy row requires valid start_time and exercise_title.",
        ),
      );
      continue;
    }
    const key = `${title}|${startIso}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, title, startIso, endIso, steps: [] };
      groups.set(key, group);
    }
    const reps = parseOptionalNumber(get(row, "reps"));
    const duration = parseOptionalNumber(get(row, "duration_seconds"));
    const distKm = parseOptionalNumber(get(row, "distance_km"));
    const weightKg = parseOptionalNumber(get(row, "weight_kg"));
    const weightLbs = parseOptionalNumber(get(row, "weight_lbs"));
    const rpe = parseOptionalNumber(get(row, "rpe"));
    const setType = get(row, "set_type").trim().toLowerCase();
    const roleMap: Record<string, string> = {
      warmup: "fitdata:warmup",
      normal: "fitdata:working",
      dropset: "fitdata:drop",
      failure: "fitdata:failure",
    };

    const metrics: Array<{ metric: string; value: number; unit: string }> = [];
    if (reps !== undefined)
      metrics.push({
        metric: "fitdata:repetitions",
        value: Math.round(reps),
        unit: "1",
      });
    if (duration !== undefined)
      metrics.push({ metric: "fitdata:duration", value: duration, unit: "s" });
    if (distKm !== undefined)
      metrics.push({
        metric: "fitdata:distance",
        value: distKm * 1000,
        unit: "m",
      });
    if (!metrics.length)
      metrics.push({ metric: "fitdata:repetitions", value: 1, unit: "1" });

    const load =
      weightKg !== undefined
        ? {
            basis: "external_total" as const,
            amount: { value: weightKg, unit: "kg" },
          }
        : weightLbs !== undefined
          ? {
              basis: "external_total" as const,
              amount: { value: weightLbs, unit: "[lb_av]" },
            }
          : undefined;

    group.steps.push({
      id: `step-${group.steps.length + 1}`,
      exercise: { opaque: exercise, name: exercise },
      ...(setType && roleMap[setType] ? { role: roleMap[setType] } : {}),
      result: {
        kind: "completed",
        metrics,
        ...(load ? { load } : {}),
        ...(rpe !== undefined && rpe >= 0 && rpe <= 10 ? { rpe } : {}),
      },
    });
  }

  if (rejectedRows > 0 && context.mode === "strict") {
    return {
      status: "rejected",
      report: {
        sourceItems: dataRows.length,
        acceptedItems: 0,
        rejectedItems: rejectedRows,
        outputRecords: 0,
        issues,
      },
    };
  }

  const records: WireRecord[] = [...groups.values()].map((g) => ({
    kind: "fitness.workout",
    id: namespacedId("hevy", context.subject, "workout", g.key),
    revision: context.revision,
    subject: context.subject,
    recordedAt: context.importedAt,
    provenance: {
      kind: "imported",
      source: { provider: "hevy", externalId: g.key },
      mapper: { id: "fitdata:hevy_csv", version: mapperVersion },
    },
    sport: "fitdata:strength",
    name: g.title,
    status: "completed",
    interval: {
      start: g.startIso,
      durationSeconds: Math.max(
        0,
        (Date.parse(g.endIso) - Date.parse(g.startIso)) / 1000,
      ),
    },
    steps: g.steps,
  }));

  const validated = validateDocumentCore({ ...documentHeader, records });
  if (!validated.ok) {
    return {
      status: "rejected",
      report: {
        sourceItems: dataRows.length,
        acceptedItems: 0,
        rejectedItems: dataRows.length,
        outputRecords: 0,
        issues: [...issues, ...validated.issues],
      },
    };
  }
  return {
    status: rejectedRows > 0 ? "partial" : "complete",
    document: validated.value,
    report: {
      sourceItems: dataRows.length,
      acceptedItems: dataRows.length - rejectedRows,
      rejectedItems: rejectedRows,
      outputRecords: validated.value.records.length,
      issues: [...issues, ...validated.issues],
    },
  };
}

/** Import Strong CSV workout exports into FitData fitness.workout records. */
export function mapStrongCsv(
  csvText: string,
  context: MappingContext,
  options: { weightUnit?: "kg" | "[lb_av]" } = {},
): MappingResult {
  const issues: Issue[] = [];
  const weightUnit = options.weightUnit ?? "kg";
  if (typeof csvText !== "string" || !csvText.trim()) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [
          error("invalid_csv", "", "Expected non-empty Strong CSV text."),
        ],
      },
    };
  }
  const rows = parseCsv(csvText);
  const [headerRow, ...dataRows] = rows;
  if (!headerRow || !dataRows.length) {
    return {
      status: "rejected",
      report: {
        sourceItems: 0,
        acceptedItems: 0,
        rejectedItems: 1,
        outputRecords: 0,
        issues: [
          error(
            "invalid_csv",
            "",
            "Strong CSV requires a header and data rows.",
          ),
        ],
      },
    };
  }
  const col = new Map(headerRow.map((h, i) => [h.trim().toLowerCase(), i]));
  const get = (r: string[], name: string) => {
    const idx = col.get(name);
    return idx !== undefined ? (r[idx] ?? "") : "";
  };

  type Group = {
    key: string;
    title: string;
    startIso: string;
    durationSeconds: number;
    steps: NonNullable<
      Extract<WireRecord, { kind: "fitness.workout" }>["steps"]
    >;
  };
  const groups = new Map<string, Group>();
  let rejectedRows = 0;

  for (const [idx, row] of dataRows.entries()) {
    const dateRaw = get(row, "date").trim();
    const title = get(row, "workout name").trim() || "Strong Workout";
    const exercise = get(row, "exercise name").trim();
    const startIso = parseHevyTimestamp(dateRaw);
    if (!startIso || !exercise) {
      rejectedRows++;
      issues.push(
        error(
          "invalid_row",
          `/rows/${idx + 1}`,
          "Strong row requires valid Date and Exercise Name.",
        ),
      );
      continue;
    }
    const key = `${title}|${startIso}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title,
        startIso,
        durationSeconds: parseDurationToSeconds(get(row, "duration")),
        steps: [],
      };
      groups.set(key, group);
    }
    const reps = parseOptionalNumber(get(row, "reps"));
    const seconds = parseOptionalNumber(get(row, "seconds"));
    const distance = parseOptionalNumber(get(row, "distance"));
    const weight = parseOptionalNumber(get(row, "weight"));
    const rpe = parseOptionalNumber(get(row, "rpe"));
    const setOrder = get(row, "set order").trim().toUpperCase();

    const metrics: Array<{ metric: string; value: number; unit: string }> = [];
    if (reps !== undefined)
      metrics.push({
        metric: "fitdata:repetitions",
        value: Math.round(reps),
        unit: "1",
      });
    if (seconds !== undefined && seconds > 0)
      metrics.push({ metric: "fitdata:duration", value: seconds, unit: "s" });
    if (distance !== undefined && distance > 0)
      metrics.push({ metric: "fitdata:distance", value: distance, unit: "m" });
    if (!metrics.length)
      metrics.push({ metric: "fitdata:repetitions", value: 1, unit: "1" });

    group.steps.push({
      id: `step-${group.steps.length + 1}`,
      exercise: { opaque: exercise, name: exercise },
      role:
        setOrder === "W"
          ? "fitdata:warmup"
          : setOrder === "D"
            ? "fitdata:drop"
            : "fitdata:working",
      result: {
        kind: "completed",
        metrics,
        ...(weight !== undefined && weight > 0
          ? {
              load: {
                basis: "external_total",
                amount: { value: weight, unit: weightUnit },
              },
            }
          : {}),
        ...(rpe !== undefined && rpe >= 0 && rpe <= 10 ? { rpe } : {}),
      },
    });
  }

  if (rejectedRows > 0 && context.mode === "strict") {
    return {
      status: "rejected",
      report: {
        sourceItems: dataRows.length,
        acceptedItems: 0,
        rejectedItems: rejectedRows,
        outputRecords: 0,
        issues,
      },
    };
  }

  const records: WireRecord[] = [...groups.values()].map((g) => ({
    kind: "fitness.workout",
    id: namespacedId("strong", context.subject, "workout", g.key),
    revision: context.revision,
    subject: context.subject,
    recordedAt: context.importedAt,
    provenance: {
      kind: "imported",
      source: { provider: "strong", externalId: g.key },
      mapper: { id: "fitdata:strong_csv", version: mapperVersion },
    },
    sport: "fitdata:strength",
    name: g.title,
    status: "completed",
    interval: { start: g.startIso, durationSeconds: g.durationSeconds },
    steps: g.steps,
  }));

  const validated = validateDocumentCore({ ...documentHeader, records });
  if (!validated.ok) {
    return {
      status: "rejected",
      report: {
        sourceItems: dataRows.length,
        acceptedItems: 0,
        rejectedItems: dataRows.length,
        outputRecords: 0,
        issues: [...issues, ...validated.issues],
      },
    };
  }
  return {
    status: rejectedRows > 0 ? "partial" : "complete",
    document: validated.value,
    report: {
      sourceItems: dataRows.length,
      acceptedItems: dataRows.length - rejectedRows,
      rejectedItems: rejectedRows,
      outputRecords: validated.value.records.length,
      issues: [...issues, ...validated.issues],
    },
  };
}
