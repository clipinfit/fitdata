import type { DeviceInfo } from "@fitdata/core";
import { z } from "zod";
import {
  documentHeader,
  type FitDataDocument,
  type FitDataRecord,
  type MetricAmount,
  subjectIdSchema,
  timestampSchema,
  type WireRecord,
} from "../schema.js";
import {
  error,
  type Issue,
  inspectJson,
  validateDocumentCore,
} from "../validate-document.js";

const contextSchema = z.strictObject({
  subject: subjectIdSchema,
  importedAt: timestampSchema,
  revision: z.int().positive(),
  mode: z.enum(["strict", "partial"]),
  /** Control whether raw source payloads are copied into record extensions (default "inline"). */
  sourceRetention: z.enum(["inline", "omit"]).optional(),
  /** Optional caller-assigned immutable version for versioned definitions (e.g. foods). */
  definitionVersion: z.string().min(1).max(200).optional(),
});
export type MappingContext = z.input<typeof contextSchema>;
type Context = z.output<typeof contextSchema>;
export type MappingItemResult = {
  index: number;
  status: "accepted" | "rejected";
  records: FitDataRecord[];
  issues: Issue[];
};
export type MappingReport = {
  sourceItems: number;
  acceptedItems: number;
  rejectedItems: number;
  outputRecords: number;
  issues: Issue[];
  items?: MappingItemResult[];
};
export type MappingResult =
  | {
      status: "complete" | "partial";
      document: FitDataDocument;
      report: MappingReport;
    }
  | { status: "rejected"; report: MappingReport };
export type MappingTools = {
  context: Context;
  issue: (issue: Issue) => void;
  base: (
    entity: string,
    externalId: string,
    source: z.output<typeof jsonSchema>,
    device?: string | DeviceInfo,
  ) => {
    id: string;
    revision: number;
    subject: string;
    recordedAt: string;
    provenance: {
      kind: "imported";
      source: {
        provider: string;
        externalId: string;
        device?: string | DeviceInfo;
        originalSource?: string;
      };
      mapper: { id: string; version: string };
    };
    extensions?: Record<string, z.output<typeof jsonSchema>>;
  };
};
const jsonSchema = z.json();
type Json = z.output<typeof jsonSchema>;
export const sourceIdSchema = z.union([
  z.string().min(1).max(200),
  z.int().nonnegative().safe(),
]);
export const nullableNumber = z.number().nonnegative().nullable().optional();
export const mapperVersion = "0.1.0-beta.2";
export const namespacedId = (
  provider: string,
  subject: string,
  entity: string,
  id: string,
) =>
  `${provider}:${encodeURIComponent(subject)}:${entity}:${encodeURIComponent(id)}`;

export function sourceResidue(
  value: Json,
  issue: MappingTools["issue"],
  path = "",
): Json {
  if (Array.isArray(value))
    return value.map((child, i) => sourceResidue(child, issue, `${path}/${i}`));
  if (value !== null && typeof value === "object") {
    const entries: Array<[string, Json]> = [];
    for (const [key, child] of Object.entries(value)) {
      if (
        /^(userAccessToken|access_token|refresh_token|authorization|client_secret)$/i.test(
          key,
        )
      ) {
        issue({
          code: "redacted_credential",
          path: `${path}/${key}`,
          message: "Credential excluded from source residue.",
          severity: "warning",
        });
      } else entries.push([key, sourceResidue(child, issue, `${path}/${key}`)]);
    }
    return Object.fromEntries(entries);
  }
  return value;
}

function makeBase(
  provider: string,
  mapper: string,
  context: Context,
  issue: MappingTools["issue"],
): MappingTools["base"] {
  const retainSource = context.sourceRetention !== "omit";
  return (entity, externalId, source, device) => ({
    id: namespacedId(provider, context.subject, entity, externalId),
    revision: context.revision,
    subject: context.subject,
    recordedAt: context.importedAt,
    provenance: {
      kind: "imported",
      source: { provider, externalId, ...(device ? { device } : {}) },
      mapper: { id: `fitdata:${mapper}`, version: mapperVersion },
    },
    ...(retainSource
      ? { extensions: { [`${provider}:source`]: sourceResidue(source, issue) } }
      : {}),
  });
}

/** Map and validate one source item; suitable for per-event webhook/queue ingestion. */
export function mapItem<T>({
  input,
  context: rawContext,
  provider,
  mapper,
  schema,
  convert,
  index = 0,
}: {
  input: unknown;
  context: MappingContext;
  provider: string;
  mapper: string;
  schema: z.ZodType<T>;
  convert: (input: T, tools: MappingTools, original: Json) => WireRecord[];
  index?: number;
}): MappingItemResult {
  const contextResult = contextSchema.safeParse(rawContext);
  if (!contextResult.success) {
    return {
      index,
      status: "rejected",
      records: [],
      issues: [
        error(
          "invalid_context",
          "/context",
          "Subject, import time, positive revision, and strict/partial mode are required.",
        ),
      ],
    };
  }
  const inputIssues = inspectJson(input);
  if (inputIssues.length) {
    return { index, status: "rejected", records: [], issues: inputIssues };
  }
  const parsedJson = jsonSchema.safeParse(input);
  if (!parsedJson.success) {
    return {
      index,
      status: "rejected",
      records: [],
      issues: [error("invalid_source", "", "Source item must be valid JSON.")],
    };
  }
  const parsedItem = schema.safeParse(parsedJson.data);
  if (!parsedItem.success) {
    return {
      index,
      status: "rejected",
      records: [],
      issues: parsedItem.error.issues
        .slice(0, 50)
        .map((i) =>
          error(
            "invalid_source",
            `/${i.path.map(String).join("/")}`,
            i.message,
          ),
        ),
    };
  }
  const context = contextResult.data;
  const itemIssues: Issue[] = [];
  const issue = (i: Issue) => itemIssues.push(i);
  const base = makeBase(provider, mapper, context, issue);
  const output = convert(
    parsedItem.data,
    { context, issue, base },
    parsedJson.data,
  );
  const checked = validateDocumentCore({ ...documentHeader, records: output });
  if (!checked.ok) itemIssues.push(...checked.issues);
  if (!checked.ok || itemIssues.some((i) => i.severity === "error")) {
    return { index, status: "rejected", records: [], issues: itemIssues };
  }
  return {
    index,
    status: "accepted",
    records: checked.value.records,
    issues: [...itemIssues, ...checked.issues],
  };
}

export function mapBatch<T>({
  input,
  context: rawContext,
  provider,
  mapper,
  schema,
  convert,
}: {
  input: unknown;
  context: MappingContext;
  provider: string;
  mapper: string;
  schema: z.ZodType<T>;
  convert: (input: T, tools: MappingTools, original: Json) => WireRecord[];
}): MappingResult {
  const report: MappingReport = {
    sourceItems: Array.isArray(input) ? input.length : 0,
    acceptedItems: 0,
    rejectedItems: 0,
    outputRecords: 0,
    issues: [],
  };
  const reject = (): MappingResult => ({ status: "rejected", report });
  const contextResult = contextSchema.safeParse(rawContext);
  if (!contextResult.success) {
    report.issues.push(
      error(
        "invalid_context",
        "/context",
        "Subject, import time, positive revision, and strict/partial mode are required.",
      ),
    );
    return reject();
  }
  const context = contextResult.data;
  const inputIssues = inspectJson(input);
  if (inputIssues.length) {
    report.issues.push(...inputIssues);
    return reject();
  }
  const batch = z.array(jsonSchema).max(1000).safeParse(input);
  if (!batch.success) {
    report.issues.push(
      error("invalid_batch", "", "Expected at most 1000 source items."),
    );
    return reject();
  }
  const records: FitDataDocument["records"] = [];
  const seen = new Set<string>();
  const itemResults: MappingItemResult[] = [];
  for (const [index, original] of batch.data.entries()) {
    const itemResult = mapItem({
      input: original,
      context: rawContext,
      provider,
      mapper,
      schema,
      convert,
      index,
    });
    const duplicateIssues: Issue[] = [];
    if (itemResult.status === "accepted") {
      for (const record of itemResult.records) {
        const key =
          "revision" in record
            ? `rev:${record.id}:${record.revision}`
            : `ver:${record.id}:${record.version}`;
        if (seen.has(key)) {
          duplicateIssues.push(
            error(
              "duplicate_source_identity",
              "",
              "Source identity occurs more than once in this batch.",
            ),
          );
        }
      }
    }
    const allItemIssues = [...itemResult.issues, ...duplicateIssues];
    report.issues.push(
      ...allItemIssues.map((i) => ({ ...i, path: `/items/${index}${i.path}` })),
    );
    if (itemResult.status === "rejected" || duplicateIssues.length > 0) {
      report.rejectedItems++;
      itemResults.push({
        index,
        status: "rejected",
        records: [],
        issues: allItemIssues,
      });
      continue;
    }
    report.acceptedItems++;
    for (const record of itemResult.records) {
      const key =
        "revision" in record
          ? `rev:${record.id}:${record.revision}`
          : `ver:${record.id}:${record.version}`;
      seen.add(key);
      records.push(record);
    }
    itemResults.push(itemResult);
  }
  report.items = itemResults;
  if (report.rejectedItems && context.mode === "strict") return reject();
  const checked = validateDocumentCore({ ...documentHeader, records });
  if (!checked.ok) {
    report.issues.push(...checked.issues);
    return reject();
  }
  report.outputRecords = records.length;
  return {
    status: report.rejectedItems ? "partial" : "complete",
    document: checked.value,
    report,
  };
}

export function metricList(
  fields: ReadonlyArray<readonly [string, number | null | undefined, string]>,
): MetricAmount[] {
  return fields.flatMap(([metric, value, unit]) =>
    value == null ? [] : [{ metric, value, unit }],
  );
}

export function sportCode(
  raw: string,
  known: Readonly<Record<string, string>>,
  provider: string,
) {
  if (Object.hasOwn(known, raw)) return known[raw] ?? `${provider}:unknown`;
  const token =
    /^[A-Za-z0-9_.-]+$/.test(raw) && !raw.startsWith("encoded_")
      ? raw
      : `encoded_${Array.from(new TextEncoder().encode(raw), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  return `${provider}:${token}`;
}
