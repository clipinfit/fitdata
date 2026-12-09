import type { Metadata } from "next";
import { FitDataValidator } from "@/components/fitdata-validator";
import { loadExamplePresets } from "@/lib/examples";

export const metadata: Metadata = {
  title: "Live Validator",
  description:
    "Validate FitData documents and standalone domain entities in your browser using the TypeScript SDK.",
};

export default function ValidatorPage() {
  const presets = loadExamplePresets();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-2">
        <span className="font-mono text-xs font-medium uppercase tracking-wider text-fd-primary">
          Interactive Playground
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-fd-foreground">
          FitData Live Validator
        </h1>
        <p className="max-w-2xl text-sm text-fd-muted-foreground">
          Runs{" "}
          <code className="rounded bg-fd-muted px-1.5 py-0.5 font-mono text-xs text-fd-foreground">
            validateDocument
          </code>{" "}
          and standalone domain validators from the workspace packages directly
          in your browser. Load any synthetic example below or paste your own
          JSON.
        </p>
      </div>

      <FitDataValidator presets={presets} />
    </main>
  );
}
