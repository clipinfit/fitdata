import {
  documentHeader,
  documentHeaderSchema,
  type FitDataDocument,
  type FitDataDocumentHeader,
  type FitDataRecord,
  LIMITS,
} from "./schema.js";
import {
  entityKey,
  error,
  type Issue,
  type ProfileValidator,
  type Result,
  SUPPORTED_PROFILES,
  type ValidateDocumentOptions,
  type ValidateRecordOptions,
  VERSIONED_RECORD_KINDS,
  validateDocumentCore,
  validateRecordCore,
} from "./validate-document.js";

export type JsonLinesStreamEvent =
  | { kind: "header"; header: FitDataDocumentHeader; graphChecked: boolean }
  | {
      kind: "record";
      index: number;
      line: number;
      record: FitDataRecord;
      issues: Issue[];
    }
  | { kind: "error"; line: number; issues: Issue[] }
  | {
      kind: "complete";
      recordCount: number;
      graphChecked: boolean;
      issues: Issue[];
    };

export type JsonLinesStreamOptions = {
  maxLineBytes?: number;
  maxRecords?: number;
  signal?: AbortSignal;
  /**
   * When true, buffers validated records to perform full cross-record reference,
   * cycle, and custom profile checks at EOF (reported in the final `complete` event).
   * When false (default), runs bounded-memory header and per-record profile checks only.
   */
  verifyGraph?: boolean;
  labRegistry?: ValidateDocumentOptions["labRegistry"];
  nutrientRegistry?: ValidateDocumentOptions["nutrientRegistry"];
  profileValidators?: Readonly<Record<string, ProfileValidator>>;
};

export function serializeDocument(document: FitDataDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

/** JSONL uses one header line, followed by one record per line. */
export function serializeJsonLines(document: FitDataDocument): string {
  const { records, ...header } = document;
  return `${[JSON.stringify(header), ...records.map((r) => JSON.stringify(r))].join("\n")}\n`;
}

/** Streaming JSONL serializer yielding one newline-terminated line at a time. */
export function* serializeJsonLinesStream(
  header: FitDataDocumentHeader,
  records: Iterable<FitDataRecord>,
): Generator<string, void, undefined> {
  yield `${JSON.stringify(header)}\n`;
  for (const record of records) yield `${JSON.stringify(record)}\n`;
}

export function createDocumentIo(validators: {
  validateDocument: (
    input: unknown,
    options?: ValidateDocumentOptions,
  ) => Result<FitDataDocument>;
  validateRecord: (
    input: unknown,
    options?: ValidateRecordOptions,
  ) => Result<FitDataRecord>;
}) {
  function parseDocument(
    text: string,
    options?: ValidateDocumentOptions,
  ): Result<FitDataDocument> {
    if (new TextEncoder().encode(text).byteLength > LIMITS.bytes)
      return {
        ok: false,
        issues: [error("input_limit", "", "Document exceeds the byte limit.")],
      };
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      return {
        ok: false,
        issues: [error("invalid_json", "", "Input is not valid JSON.")],
      };
    }
    return validators.validateDocument(input, options);
  }

  /**
   * Bounded-memory streaming JSONL reader & per-record validator.
   * Enforces header and per-record profile rules (audit, multi_subject, closed_graph header,
   * identity consistency) during streaming. Set `verifyGraph: true` for indexed cross-record
   * reference and cycle closure at stream completion.
   */
  async function* parseJsonLinesStream(
    lines: Iterable<string> | AsyncIterable<string>,
    options: JsonLinesStreamOptions = {},
  ): AsyncGenerator<JsonLinesStreamEvent, void, undefined> {
    const maxLineBytes = options.maxLineBytes ?? 4_194_304;
    const maxRecords = options.maxRecords ?? Number.POSITIVE_INFINITY;
    const verifyGraph = options.verifyGraph ?? false;
    const customProfiles = options.profileValidators ?? {};
    const encoder = new TextEncoder();
    let lineNumber = 0;
    let recordIndex = 0;
    let header: FitDataDocumentHeader | undefined;
    let requireMultiSubject = false;
    let requireAudit = false;
    const externalKeys = new Set<string>();
    const seenKeys = new Set<string>();
    const identities = new Map<
      string,
      {
        kind: string;
        lifecycle: "revision" | "version";
        subject: string | undefined;
      }
    >();
    const bufferedRecords: FitDataRecord[] = [];

    for await (const rawLine of lines) {
      if (options.signal?.aborted) {
        yield {
          kind: "error",
          line: lineNumber + 1,
          issues: [error("aborted", "", "Stream parsing was cancelled.")],
        };
        return;
      }
      const line = rawLine.replace(/\r$/, "");
      if (!line.trim()) continue;
      lineNumber++;
      if (encoder.encode(line).byteLength > maxLineBytes) {
        yield {
          kind: "error",
          line: lineNumber,
          issues: [
            error(
              "input_limit",
              `/lines/${lineNumber}`,
              "JSONL line exceeds the per-line byte limit.",
            ),
          ],
        };
        if (!header) return;
        continue;
      }
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(line);
      } catch {
        yield {
          kind: "error",
          line: lineNumber,
          issues: [
            error(
              "invalid_json",
              `/lines/${lineNumber}`,
              "Line is not valid JSON.",
            ),
          ],
        };
        if (!header) return;
        continue;
      }
      if (!header) {
        const parsedHeader = documentHeaderSchema.safeParse(parsedJson);
        if (!parsedHeader.success) {
          yield {
            kind: "error",
            line: lineNumber,
            issues: parsedHeader.error.issues.map((i) =>
              error(
                `shape.${i.code}`,
                `/lines/1/${i.path.map(String).join("/")}`,
                i.message,
              ),
            ),
          };
          return;
        }
        const h = parsedHeader.data;
        const headerIssues: Issue[] = [];
        for (const profile of h.requiredProfiles ?? []) {
          if (
            !SUPPORTED_PROFILES.has(profile) &&
            !Object.hasOwn(customProfiles, profile)
          ) {
            headerIssues.push(
              error(
                "unknown_required_profile",
                "/lines/1/requiredProfiles",
                `Required profile ${profile} is not supported by this validator.`,
              ),
            );
          }
        }
        const activeProfiles = new Set([
          ...(h.profiles ?? []),
          ...(h.requiredProfiles ?? []),
        ]);
        requireMultiSubject = activeProfiles.has(
          "fitdata:profile.multi_subject",
        );
        requireAudit = activeProfiles.has("fitdata:profile.audit");
        const requireClosedGraph = activeProfiles.has(
          "fitdata:profile.closed_graph",
        );
        if (requireAudit && !h.producer)
          headerIssues.push(
            error(
              "missing_producer",
              "/lines/1/producer",
              "The audit profile requires a document producer.",
            ),
          );
        if (requireClosedGraph && h.references !== "closed")
          headerIssues.push(
            error(
              "closed_graph_required",
              "/lines/1/references",
              "The closed_graph profile requires references to be closed.",
            ),
          );
        for (const extRef of h.externalReferences ?? []) {
          const k = entityKey(extRef);
          if (externalKeys.has(k))
            headerIssues.push(
              error(
                "duplicate_reference",
                "/lines/1/externalReferences",
                "External references must be unique.",
              ),
            );
          externalKeys.add(k);
        }
        if (h.references === "closed" && externalKeys.size)
          headerIssues.push(
            error(
              "external_in_closed",
              "/lines/1/externalReferences",
              "A closed document cannot declare external references.",
            ),
          );
        if (headerIssues.length) {
          yield { kind: "error", line: lineNumber, issues: headerIssues };
          return;
        }
        header = h;
        yield { kind: "header", header, graphChecked: verifyGraph };
        continue;
      }
      if (recordIndex >= maxRecords) {
        yield {
          kind: "error",
          line: lineNumber,
          issues: [
            error(
              "input_limit",
              `/lines/${lineNumber}`,
              "Record limit exceeded.",
            ),
          ],
        };
        return;
      }
      const result = validators.validateRecord(parsedJson, {
        labRegistry: options.labRegistry,
        nutrientRegistry: options.nutrientRegistry,
      });
      if (!result.ok) {
        yield { kind: "error", line: lineNumber, issues: result.issues };
        recordIndex++;
        continue;
      }
      const r = result.value;
      const streamIssues: Issue[] = [...result.issues];
      const k = entityKey(r);
      if (seenKeys.has(k))
        streamIssues.push(
          error(
            "revision" in r ? "duplicate_revision" : "duplicate_version",
            "",
            "revision" in r
              ? "An ID and revision pair must be unique."
              : "An ID and version pair must be unique.",
          ),
        );
      seenKeys.add(k);
      if (externalKeys.has(k))
        streamIssues.push(
          error(
            "redundant_external",
            "",
            "An included record is not an external reference.",
          ),
        );

      if (r.kind === "core.tombstone") {
        if (
          r.targetKind !== undefined &&
          VERSIONED_RECORD_KINDS.has(r.targetKind)
        )
          streamIssues.push(
            error(
              "tombstone_versioned_target",
              "/targetKind",
              "Tombstones apply only to revisioned records, not versioned definitions.",
            ),
          );
        const identity = identities.get(r.id);
        if (identity?.lifecycle === "version")
          streamIssues.push(
            error(
              "tombstone_versioned_target",
              "",
              "Tombstones apply only to revisioned records, not versioned definitions.",
            ),
          );
        if (
          r.targetKind !== undefined &&
          identity &&
          identity.kind !== r.targetKind
        )
          streamIssues.push(
            error(
              "tombstone_kind_mismatch",
              "/targetKind",
              "Tombstone targetKind disagrees with another revision of the same ID.",
            ),
          );
      } else {
        const lifecycle = "revision" in r ? "revision" : "version";
        const subject =
          r.subject !== undefined
            ? r.subject
            : lifecycle === "revision"
              ? header.subject
              : undefined;
        if (lifecycle === "revision") {
          if (requireMultiSubject && subject === undefined)
            streamIssues.push(
              error(
                "missing_subject",
                "/subject",
                "The multi_subject profile requires a subject on revisioned records.",
              ),
            );
          if (requireAudit && r.recordedAt === undefined)
            streamIssues.push(
              error(
                "missing_recorded_at",
                "/recordedAt",
                "The audit profile requires recordedAt on revisioned records.",
              ),
            );
          if (requireAudit && r.provenance === undefined)
            streamIssues.push(
              error(
                "missing_provenance",
                "/provenance",
                "The audit profile requires provenance on revisioned records.",
              ),
            );
        }
        const identity = identities.get(r.id);
        if (
          identity &&
          (identity.kind !== r.kind ||
            identity.lifecycle !== lifecycle ||
            (identity.subject !== undefined &&
              subject !== undefined &&
              identity.subject !== subject))
        )
          streamIssues.push(
            error(
              "identity_changed",
              "",
              "Revisions or versions cannot change record kind, lifecycle, or subject.",
            ),
          );
        identities.set(r.id, {
          kind: identity?.kind ?? r.kind,
          lifecycle: identity?.lifecycle ?? lifecycle,
          subject: identity?.subject ?? subject,
        });
      }

      if (streamIssues.some((i) => i.severity === "error")) {
        yield { kind: "error", line: lineNumber, issues: streamIssues };
      } else {
        if (verifyGraph) bufferedRecords.push(r);
        yield {
          kind: "record",
          index: recordIndex,
          line: lineNumber,
          record: r,
          issues: streamIssues,
        };
      }
      recordIndex++;
    }

    if (header) {
      let completionIssues: Issue[] = [];
      if (verifyGraph) {
        const full = validators.validateDocument(
          { ...header, records: bufferedRecords },
          {
            labRegistry: options.labRegistry,
            nutrientRegistry: options.nutrientRegistry,
            profileValidators: options.profileValidators,
          },
        );
        completionIssues = full.issues;
      }
      yield {
        kind: "complete",
        recordCount: recordIndex,
        graphChecked: verifyGraph,
        issues: completionIssues,
      };
    }
  }

  function parseJsonLines(
    text: string,
    options?: ValidateDocumentOptions,
  ): Result<FitDataDocument> {
    if (new TextEncoder().encode(text).byteLength > LIMITS.bytes)
      return {
        ok: false,
        issues: [error("input_limit", "", "Document exceeds the byte limit.")],
      };
    const lines = text.trimEnd().split(/\r?\n/);
    if (lines.length > LIMITS.records + 1)
      return {
        ok: false,
        issues: [error("input_limit", "", "Too many JSONL records.")],
      };
    const values: unknown[] = [];
    for (const [i, line] of lines.entries()) {
      try {
        values.push(JSON.parse(line));
      } catch {
        return {
          ok: false,
          issues: [
            error("invalid_json", `/lines/${i + 1}`, "Line is not valid JSON."),
          ],
        };
      }
    }
    const [header, ...records] = values;
    if (
      typeof header !== "object" ||
      header === null ||
      Array.isArray(header) ||
      "records" in header
    )
      return {
        ok: false,
        issues: [
          error(
            "invalid_header",
            "/lines/1",
            "Expected a document header without records.",
          ),
        ],
      };
    return validators.validateDocument({ ...header, records }, options);
  }

  return { parseDocument, parseJsonLines, parseJsonLinesStream };
}

const coreIo = createDocumentIo({
  validateDocument: validateDocumentCore,
  validateRecord: validateRecordCore,
});

export const parseDocumentCore = coreIo.parseDocument;
export const parseJsonLinesCore = coreIo.parseJsonLines;
export const parseJsonLinesStreamCore = coreIo.parseJsonLinesStream;
export { documentHeader };
