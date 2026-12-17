import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Database,
  FileCode2,
  GitBranch,
  HeartPulse,
  Layers,
  ShieldCheck,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { FitDataMark } from "@/components/fitdata-brand";
import { HeroRecordTabs } from "@/components/hero-record-tabs";

const DOMAINS = [
  {
    pkg: "@fitdata/core",
    title: "Core",
    href: "/docs/spec/core",
    icon: Activity,
    description:
      "Optional-ownership envelopes, exact decimal strings, UCUM unit conversions, provenance, time variants, and generic measurements, series, and summaries.",
    kinds: [
      "core.measurement",
      "core.series",
      "core.summary",
      "core.tombstone",
    ],
  },
  {
    pkg: "@fitdata/health",
    title: "Health",
    href: "/docs/spec/health",
    icon: HeartPulse,
    description:
      "Sleep, status periods, check-ins, and laboratory biomarkers, tests, specimens, results, and reports with a 55-biomarker / 87-test LOINC registry.",
    kinds: [
      "health.sleep",
      "health.status",
      "health.checkin",
      "health.biomarker",
      "health.lab_test",
      "health.specimen",
      "health.lab_result",
      "health.lab_report",
    ],
  },
  {
    pkg: "@fitdata/fitness",
    title: "Fitness",
    href: "/docs/spec/fitness",
    icon: Layers,
    description:
      "Step-based strength routines, timed class timelines with linear ramps and cues, multi-session programs, assignments, workouts, and thresholds.",
    kinds: [
      "fitness.routine",
      "fitness.workout",
      "fitness.threshold",
      "fitness.program",
      "fitness.assignment",
      "fitness.profile",
    ],
  },
  {
    pkg: "@fitdata/nutrition",
    title: "Nutrition",
    href: "/docs/spec/nutrition",
    icon: Utensils,
    description:
      "Versioned foods, nutrients, and recipes, immutable historical intake snapshots, serving conversions, exact meal revisions, goals, and profiles.",
    kinds: [
      "nutrition.food",
      "nutrition.nutrient",
      "nutrition.intake",
      "nutrition.meal",
      "nutrition.goal",
      "nutrition.recipe",
      "nutrition.profile",
    ],
  },
];

const PRINCIPLES = [
  {
    icon: Database,
    title: "Entities first, ownership optional",
    body: "Standalone records require only kind and id. Multi-user and audit guarantees are enforced cleanly through document profiles, not mandatory user IDs on every reusable routine or food.",
  },
  {
    icon: GitBranch,
    title: "Separate version & revision lifecycles",
    body: "Reusable definitions (lab tests, routines, foods) use string versions. Personal events (lab results, workouts, intakes) use integer revisions with deterministic tombstone history.",
  },
  {
    icon: ShieldCheck,
    title: "JSON Schema + semantic validation",
    body: "Every package ships Draft 2020-12 JSON Schema for structure alongside TypeScript validators checking units, timelines, recalculated nutrition snapshots, and closed reference graphs.",
  },
  {
    icon: FileCode2,
    title: "Offline mappers with source residue",
    body: "Pure offline adapters normalize Strava, Garmin, Oura, Ultrahuman, Google Health, Withings, FIT, GPX, Apple Health, Health Connect, Hevy, Strong, Open Food Facts, and Convex Wearables while preserving source JSON and stripping known credentials.",
  },
];

const SCHEMAS = [
  { label: "fitdata.schema.json", href: "/schemas/fitdata.schema.json" },
  { label: "core.schema.json", href: "/schemas/core.schema.json" },
  { label: "health.schema.json", href: "/schemas/health.schema.json" },
  { label: "fitness.schema.json", href: "/schemas/fitness.schema.json" },
  { label: "nutrition.schema.json", href: "/schemas/nutrition.schema.json" },
  { label: "lab-registry.json", href: "/schemas/lab-registry.json" },
  { label: "llms.txt", href: "/llms.txt" },
];

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-fd-border">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_-20%,rgba(16,185,129,0.14),transparent)]"
        />
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="flex min-w-0 flex-col gap-5 sm:gap-6 lg:col-span-6">
              <div className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-fd-border bg-fd-card px-3 py-1 font-mono text-[11px] text-fd-muted-foreground sm:text-xs">
                <span className="size-2 shrink-0 rounded-full bg-emerald-500" />
                <span className="truncate">
                  0.1.0-beta.2 · Apache-2.0 · Open Specification
                </span>
              </div>

              <h1 className="text-3xl leading-[1.12] font-bold tracking-tight text-fd-foreground sm:text-5xl">
                Portable health, fitness, and nutrition data.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-fd-muted-foreground sm:text-lg">
                FitData is a vendor-neutral specification, JSON Schema family,
                and TypeScript SDK for health (wearables, sleep, and lab
                results), fitness, and nutrition records. One uniform{" "}
                <code className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-[13px] text-fd-foreground sm:text-sm">
                  domain.noun
                </code>{" "}
                entity model—built for apps, pipelines, and AI agents.
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                <Link
                  href="/docs"
                  className="col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-fd-primary px-4 py-2.5 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90 sm:col-span-1 sm:justify-start"
                >
                  Read the Docs
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/docs/spec"
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-fd-border bg-fd-card px-3.5 py-2.5 text-sm font-medium text-fd-foreground transition-colors hover:bg-fd-muted sm:justify-start sm:px-4"
                >
                  Browse the Spec
                </Link>
                <Link
                  href="/validator"
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-fd-border bg-fd-background px-3.5 py-2.5 text-sm font-medium text-fd-muted-foreground transition-colors hover:text-fd-foreground sm:justify-start sm:px-4"
                >
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  Live Validator
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-fd-border pt-5 sm:grid-cols-4 sm:pt-6">
                <div className="min-w-0">
                  <div className="font-mono text-xl font-bold text-fd-foreground sm:text-2xl">
                    25
                  </div>
                  <div className="text-xs text-fd-muted-foreground">
                    Canonical kinds
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-xl font-bold text-fd-foreground sm:text-2xl">
                    5
                  </div>
                  <div className="text-xs text-fd-muted-foreground">
                    Domain packages
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-xl font-bold text-fd-foreground sm:text-2xl">
                    55 / 87
                  </div>
                  <div className="text-xs text-fd-muted-foreground">
                    LOINC biomarkers/tests
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-xl font-bold text-fd-foreground sm:text-2xl">
                    14
                  </div>
                  <div className="text-xs text-fd-muted-foreground">
                    Offline mappers
                  </div>
                </div>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <HeroRecordTabs />
            </div>
          </div>
        </div>
      </section>

      {/* Domains */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
        <div className="mb-8 flex flex-col gap-2 sm:mb-10">
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-fd-primary">
            Domain Architecture
          </span>
          <h2 className="text-2xl font-bold tracking-tight text-fd-foreground sm:text-3xl">
            Four independent domains. One unified document.
          </h2>
          <p className="max-w-2xl text-sm text-fd-muted-foreground sm:text-base">
            Import a standalone domain package or compose every record kind in a
            single JSON/JSONL FitData document with closed reference validation.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
          {DOMAINS.map((domain) => {
            const Icon = domain.icon;
            return (
              <Link
                key={domain.pkg}
                href={domain.href}
                className="group flex min-w-0 flex-col justify-between rounded-2xl border border-fd-border bg-fd-card p-5 transition-colors hover:border-fd-primary/50 sm:p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2.5">
                      <span className="inline-flex size-9 items-center justify-center rounded-lg border border-fd-border bg-fd-muted/60 text-fd-primary">
                        <Icon className="size-4" />
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-fd-foreground">
                          {domain.title}
                        </h3>
                        <code className="font-mono text-xs text-fd-muted-foreground">
                          {domain.pkg}
                        </code>
                      </div>
                    </div>
                    <ArrowRight className="size-4 text-fd-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-fd-primary" />
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-fd-muted-foreground">
                    {domain.description}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-fd-border/70 pt-4">
                  {domain.kinds.map((kind) => (
                    <code
                      key={kind}
                      className="rounded-md bg-fd-muted px-2 py-0.5 font-mono text-[11px] text-fd-foreground"
                    >
                      {kind}
                    </code>
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Design principles */}
      <section className="border-y border-fd-border bg-fd-muted/30">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
          <div className="mb-8 flex flex-col gap-2 sm:mb-10">
            <span className="font-mono text-xs font-medium uppercase tracking-wider text-fd-primary">
              Specification Principles
            </span>
            <h2 className="text-2xl font-bold tracking-tight text-fd-foreground sm:text-3xl">
              Strict where correctness matters. Flexible where apps differ.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
            {PRINCIPLES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="min-w-0 rounded-xl border border-fd-border bg-fd-card p-5 sm:p-6"
                >
                  <Icon className="mb-3 size-5 text-fd-primary" />
                  <h3 className="text-base font-semibold text-fd-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-fd-muted-foreground">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Machine-readable schemas + agent endpoints */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex flex-col justify-between gap-6 rounded-2xl border border-fd-border bg-fd-card p-5 sm:gap-8 sm:p-8 md:flex-row md:items-center">
          <div className="max-w-xl">
            <span className="font-mono text-xs font-medium uppercase tracking-wider text-fd-primary">
              Machine-Readable Artifacts
            </span>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-fd-foreground sm:text-2xl">
              Generated JSON Schemas and LLM-ready spec bundles
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-fd-muted-foreground">
              Download Draft 2020-12 JSON Schemas generated directly from the
              workspace Zod definitions, browse the canonical LOINC registry, or
              feed <code className="font-mono text-xs">/llms.txt</code> to your
              coding agent.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 md:max-w-md md:justify-end">
            {SCHEMAS.map((schema) => (
              <a
                key={schema.href}
                href={schema.href}
                className="rounded-lg border border-fd-border bg-fd-background px-3 py-1.5 font-mono text-xs text-fd-foreground transition-colors hover:border-fd-primary hover:text-fd-primary"
              >
                {schema.label}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-fd-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-fd-muted-foreground sm:px-6">
          <div className="flex items-center gap-2">
            <FitDataMark className="size-4" />
            <span className="font-semibold text-fd-foreground">FitData</span>
            <span>·</span>
            <span>v0.1.0-beta.2 · Apache-2.0</span>
            <span>·</span>
            <span>Maintained by CLIPIN FIT</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/docs" className="hover:text-fd-foreground">
              Docs
            </Link>
            <Link href="/docs/spec" className="hover:text-fd-foreground">
              Specification
            </Link>
            <Link href="/validator" className="hover:text-fd-foreground">
              Validator
            </Link>
            <a href="/llms.txt" className="hover:text-fd-foreground">
              llms.txt
            </a>
            <a
              href="https://github.com/clipinfit/fitdata"
              className="hover:text-fd-foreground"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
