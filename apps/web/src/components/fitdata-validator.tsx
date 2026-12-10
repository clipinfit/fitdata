"use client";

import { type ValidationIssue, validateCoreRecord } from "@fitdata/core";
import { validateFitnessRecord } from "@fitdata/fitness";
import { validateHealthRecord } from "@fitdata/health";
import { canonicalLabRegistry } from "@fitdata/health/lab-registry";
import { validateNutritionRecord } from "@fitdata/nutrition";
import { currentRecords, validateDocument } from "@fitdata/sdk";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileJson,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { ExamplePreset } from "@/lib/examples";

type ValidationOutput = {
  target: string;
  ok: boolean;
  issues: ValidationIssue[];
  recordCount?: number;
  currentCount?: number;
};

function runFitDataValidation(raw: string): ValidationOutput {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      target: "JSON syntax",
      ok: false,
      issues: [
        {
          code: "invalid_json",
          path: "/",
          message: err instanceof Error ? err.message : "Invalid JSON input.",
          severity: "error",
        },
      ],
    };
  }

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    if (obj.format === "fitdata" || "records" in obj) {
      const res = validateDocument(parsed);
      return {
        target: "FitData document (validateDocument)",
        ok: res.ok,
        issues: res.issues,
        recordCount: res.ok ? res.value.records.length : undefined,
        currentCount: res.ok ? currentRecords(res.value).length : undefined,
      };
    }

    if (typeof obj.kind === "string") {
      if (obj.kind.startsWith("core.")) {
        const res = validateCoreRecord(parsed);
        return {
          target: `Standalone record (${obj.kind})`,
          ok: res.ok,
          issues: res.issues,
        };
      }
      if (obj.kind.startsWith("health.")) {
        const res = validateHealthRecord(parsed, {
          labRegistry: canonicalLabRegistry,
        });
        return {
          target: `Standalone record (${obj.kind})`,
          ok: res.ok,
          issues: res.issues,
        };
      }
      if (obj.kind.startsWith("fitness.")) {
        const res = validateFitnessRecord(parsed);
        return {
          target: `Standalone record (${obj.kind})`,
          ok: res.ok,
          issues: res.issues,
        };
      }
      if (obj.kind.startsWith("nutrition.")) {
        const res = validateNutritionRecord(parsed);
        return {
          target: `Standalone record (${obj.kind})`,
          ok: res.ok,
          issues: res.issues,
        };
      }
    }
  }

  const fallback = validateDocument(parsed);
  return {
    target: "FitData document (validateDocument)",
    ok: fallback.ok,
    issues: fallback.issues,
  };
}

export function FitDataValidator({ presets }: { presets: ExamplePreset[] }) {
  const [selectedId, setSelectedId] = useState(presets[0]?.id ?? "");
  const [input, setInput] = useState(presets[0]?.json ?? "{}");
  const [copied, setCopied] = useState(false);

  const activePreset = presets.find((p) => p.id === selectedId);
  const result = useMemo(() => runFitDataValidation(input), [input]);

  const errors = result.issues.filter((i) => i.severity === "error");
  const warnings = result.issues.filter((i) => i.severity === "warning");

  function selectPreset(preset: ExamplePreset) {
    setSelectedId(preset.id);
    setInput(preset.json);
  }

  async function copyInput() {
    await navigator.clipboard.writeText(input);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => selectPreset(preset)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedId === preset.id
                ? "border-fd-primary bg-fd-primary/10 text-fd-foreground"
                : "border-fd-border bg-fd-card text-fd-muted-foreground hover:border-fd-foreground/30 hover:text-fd-foreground"
            }`}
          >
            <FileJson className="size-3.5" />
            {preset.label}
          </button>
        ))}
      </div>

      {activePreset ? (
        <p className="text-xs text-fd-muted-foreground">
          Source:{" "}
          <code className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-[11px] text-fd-foreground">
            {activePreset.relativePath}
          </code>{" "}
          — {activePreset.description}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-card">
          <div className="flex items-center justify-between border-b border-fd-border px-4 py-2.5">
            <span className="font-mono text-xs font-medium text-fd-muted-foreground">
              Input JSON (document or standalone entity)
            </span>
            <div className="flex items-center gap-1.5">
              {activePreset ? (
                <button
                  type="button"
                  onClick={() => setInput(activePreset.json)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-fd-muted-foreground hover:bg-fd-muted hover:text-fd-foreground"
                >
                  <RotateCcw className="size-3" />
                  Reset
                </button>
              ) : null}
              <button
                type="button"
                onClick={copyInput}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-fd-muted-foreground hover:bg-fd-muted hover:text-fd-foreground"
              >
                <Copy className="size-3" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            className="min-h-[460px] w-full flex-1 resize-y bg-fd-background p-4 font-mono text-xs leading-relaxed text-fd-foreground focus:outline-none"
          />
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fd-border px-4 py-2.5">
            <span className="font-mono text-xs font-medium text-fd-muted-foreground">
              {result.target}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                result.ok
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-red-500/15 text-red-700 dark:text-red-400"
              }`}
            >
              {result.ok ? (
                <>
                  <CheckCircle2 className="size-3.5" />
                  Valid
                </>
              ) : (
                <>
                  <XCircle className="size-3.5" />
                  Invalid
                </>
              )}
            </span>
          </div>

          <div className="flex flex-1 flex-col gap-4 overflow-auto p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-fd-border bg-fd-background p-3">
                <div className="text-[11px] text-fd-muted-foreground">
                  Errors
                </div>
                <div className="mt-0.5 font-mono text-lg font-semibold">
                  {errors.length}
                </div>
              </div>
              <div className="rounded-lg border border-fd-border bg-fd-background p-3">
                <div className="text-[11px] text-fd-muted-foreground">
                  Warnings
                </div>
                <div className="mt-0.5 font-mono text-lg font-semibold">
                  {warnings.length}
                </div>
              </div>
              {result.recordCount !== undefined ? (
                <div className="rounded-lg border border-fd-border bg-fd-background p-3">
                  <div className="text-[11px] text-fd-muted-foreground">
                    Records
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-semibold">
                    {result.recordCount}
                  </div>
                </div>
              ) : null}
              {result.currentCount !== undefined ? (
                <div className="rounded-lg border border-fd-border bg-fd-background p-3">
                  <div className="text-[11px] text-fd-muted-foreground">
                    Active view
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-semibold">
                    {result.currentCount}
                  </div>
                </div>
              ) : null}
            </div>

            {result.issues.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-fd-border p-8 text-center">
                <CheckCircle2 className="mb-2 size-8 text-emerald-600 dark:text-emerald-400" />
                <p className="text-sm font-medium text-fd-foreground">
                  Structural and semantic checks passed.
                </p>
                <p className="mt-1 max-w-sm text-xs text-fd-muted-foreground">
                  Edit any unit, reference revision, timeline segment, or target
                  in the editor to test live error reporting.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {result.issues.map((issue) => (
                  <li
                    key={`${issue.severity}:${issue.code}:${issue.path}:${issue.message}`}
                    className={`rounded-lg border p-3 text-xs ${
                      issue.severity === "error"
                        ? "border-red-500/30 bg-red-500/5"
                        : "border-amber-500/30 bg-amber-500/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {issue.severity === "error" ? (
                        <XCircle className="size-3.5 shrink-0 text-red-600 dark:text-red-400" />
                      ) : (
                        <AlertTriangle className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      )}
                      <code className="font-mono font-semibold text-fd-foreground">
                        {issue.code}
                      </code>
                      <code className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-[11px] text-fd-muted-foreground">
                        {issue.path || "/"}
                      </code>
                    </div>
                    <p className="mt-1.5 text-fd-muted-foreground">
                      {issue.message}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
