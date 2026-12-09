"use client";

import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

type RecordSample = {
  kind: string;
  pkg: string;
  lifecycle: "version" | "revision";
  specHref: string;
  caption: string;
  json: string;
};

const SAMPLES: RecordSample[] = [
  {
    kind: "health.lab_result",
    pkg: "@fitdata/health",
    lifecycle: "revision",
    specHref: "/docs/spec/health/lab",
    caption:
      "Canonical LOINC-mapped test result preserving exact source text, comparator, and lab-owned range.",
    json: `{
  "kind": "health.lab_result",
  "id": "example:glucose-result",
  "revision": 1,
  "test": {
    "kind": "identified",
    "definition": { "id": "fitdata:glucose_serum_plasma_mass", "version": "1" }
  },
  "collected": { "kind": "date", "date": "2026-11-01" },
  "status": "final",
  "review": "unreviewed",
  "raw": { "label": "Glucose", "value": "92", "unit": "mg/dL" },
  "value": { "kind": "quantity", "comparator": "=", "value": "92", "unit": "mg/dL" },
  "referenceRanges": [
    { "kind": "numeric", "purpose": "reference", "sourceKind": "laboratory", "low": "70", "high": "105", "unit": "mg/dL" }
  ]
}`,
  },
  {
    kind: "fitness.routine",
    pkg: "@fitdata/fitness",
    lifecycle: "version",
    specHref: "/docs/spec/fitness",
    caption:
      "Reusable timed cycling class with a linear FTP ramp and posture cues. No subject required.",
    json: `{
  "kind": "fitness.routine",
  "id": "example:five-minute-climb",
  "version": "1",
  "sport": "fitdata:indoor_cycling",
  "name": "Five-minute climb",
  "structure": {
    "kind": "timeline",
    "durationSeconds": 300,
    "segments": [
      {
        "id": "climb",
        "startSeconds": 0,
        "endSeconds": 300,
        "targets": [
          {
            "metric": "fitdata:power",
            "target": {
              "kind": "ramp",
              "basis": "fitdata:ftp",
              "unit": "%",
              "start": 70,
              "end": 85,
              "interpolation": "linear"
            }
          }
        ]
      }
    ],
    "cues": [
      { "atSeconds": 0, "posture": "seated", "text": "Start seated." },
      { "atSeconds": 180, "posture": "standing", "text": "Stand for the final two minutes." }
    ]
  }
}`,
  },
  {
    kind: "fitness.workout",
    pkg: "@fitdata/fitness",
    lifecycle: "revision",
    specHref: "/docs/spec/fitness",
    caption:
      "Performed session pinning an exact routine version alongside wearable summary metrics.",
    json: `{
  "kind": "fitness.workout",
  "id": "example:ride-2026-11-29",
  "revision": 1,
  "sport": "fitdata:indoor_cycling",
  "interval": {
    "start": "2026-11-29T07:30:00+01:00",
    "durationSeconds": 300
  },
  "status": "completed",
  "routine": { "id": "example:five-minute-climb", "version": "1" },
  "metrics": [
    { "metric": "fitdata:power_mean", "value": 162, "unit": "W" },
    { "metric": "fitdata:heart_rate_mean", "value": 154, "unit": "/min" }
  ],
  "sessionRpe": 7
}`,
  },
  {
    kind: "nutrition.intake",
    pkg: "@fitdata/nutrition",
    lifecycle: "revision",
    specHref: "/docs/spec/nutrition",
    caption:
      "Logged portion with immutable food snapshot and calculated scaling via fitdata:food_scaling@1.",
    json: `{
  "kind": "nutrition.intake",
  "id": "example:intake-yogurt",
  "revision": 1,
  "time": { "kind": "instant", "at": "2026-11-01T08:30:00+01:00" },
  "intake": {
    "kind": "food",
    "compositionId": "as-sold",
    "consumed": { "kind": "serving", "servingId": "small-pot", "amount": 1.5 },
    "nutrition": {
      "kind": "calculated",
      "method": "fitdata:food_scaling@1",
      "resolvedAmount": { "kind": "mass", "amount": 187.5, "unit": "g" },
      "totals": [
        { "nutrient": { "id": "example:energy", "version": "1" }, "value": { "kind": "quantity", "comparator": "=", "value": 112.5, "unit": "kcal" }, "method": "calculated" },
        { "nutrient": { "id": "example:protein", "version": "1" }, "value": { "kind": "quantity", "comparator": "=", "value": 18.75, "unit": "g" }, "method": "calculated" }
      ]
    }
  }
}`,
  },
];

export function HeroRecordTabs() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const sample = SAMPLES[activeIndex];

  async function handleCopy() {
    await navigator.clipboard.writeText(sample.json);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-fd-border bg-fd-card shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-fd-border bg-fd-muted/40 px-2.5 py-2 sm:px-3">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
          {SAMPLES.map((item, index) => (
            <button
              key={item.kind}
              type="button"
              onClick={() => setActiveIndex(index)}
              className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-xs transition-colors ${
                index === activeIndex
                  ? "bg-fd-background font-medium text-fd-foreground shadow-xs ring-1 ring-fd-border"
                  : "text-fd-muted-foreground hover:text-fd-foreground"
              }`}
            >
              {item.kind}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-fd-muted-foreground transition-colors hover:bg-fd-muted hover:text-fd-foreground"
          aria-label="Copy JSON snippet"
        >
          {copied ? (
            <>
              <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Copied</span>
            </>
          ) : (
            <>
              <Copy className="size-3.5" />
              <span className="hidden sm:inline">Copy</span>
            </>
          )}
        </button>
      </div>

      <div className="flex flex-col gap-2 border-b border-fd-border/70 px-3.5 py-2.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
        <span className="text-fd-muted-foreground">{sample.caption}</span>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="rounded bg-fd-muted px-1.5 py-0.5 text-fd-foreground">
            {sample.pkg}
          </span>
          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-400">
            {sample.lifecycle}
          </span>
          <Link
            href={sample.specHref}
            className="text-fd-primary underline-offset-4 hover:underline"
          >
            Spec →
          </Link>
        </div>
      </div>

      <pre className="max-h-[360px] w-full overflow-auto bg-fd-background/80 p-3.5 font-mono text-[11px] leading-relaxed text-fd-foreground sm:max-h-[420px] sm:p-4 sm:text-xs">
        <code>{sample.json}</code>
      </pre>
    </div>
  );
}
