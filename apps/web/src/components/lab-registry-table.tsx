"use client";

import { canonicalLabRegistry } from "@fitdata/health/lab-registry";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

export function LabRegistryTable() {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"tests" | "biomarkers">("tests");

  const biomarkerById = useMemo(() => {
    return new Map(
      canonicalLabRegistry.biomarkers.map((b) => [b.id, b] as const),
    );
  }, []);

  const filteredTests = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return canonicalLabRegistry.tests;
    return canonicalLabRegistry.tests.filter((test) => {
      const biomarker = biomarkerById.get(test.biomarker.id);
      const haystack = [
        test.id,
        ...test.names.map((n) => n.text),
        ...test.aliases.map((a) => a.text),
        ...test.supportedUnits,
        ...test.externalMappings.map((m) => m.coding.code),
        ...(biomarker?.names.map((n) => n.text) ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, biomarkerById]);

  const filteredBiomarkers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return canonicalLabRegistry.biomarkers;
    return canonicalLabRegistry.biomarkers.filter((biomarker) => {
      const haystack = [
        biomarker.id,
        biomarker.description,
        ...biomarker.names.map((n) => n.text),
        ...biomarker.aliases.map((a) => a.text),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query]);

  return (
    <div className="my-6 rounded-xl border border-fd-border bg-fd-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fd-border p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView("tests")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              view === "tests"
                ? "bg-fd-primary text-fd-primary-foreground"
                : "bg-fd-muted text-fd-muted-foreground hover:text-fd-foreground"
            }`}
          >
            Tests ({canonicalLabRegistry.tests.length})
          </button>
          <button
            type="button"
            onClick={() => setView("biomarkers")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              view === "biomarkers"
                ? "bg-fd-primary text-fd-primary-foreground"
                : "bg-fd-muted text-fd-muted-foreground hover:text-fd-foreground"
            }`}
          >
            Biomarkers ({canonicalLabRegistry.biomarkers.length})
          </button>
        </div>

        <div className="relative min-w-60 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fd-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name, ID, unit, or LOINC..."
            className="w-full rounded-md border border-fd-border bg-fd-background py-1.5 pr-3 pl-8 text-xs text-fd-foreground placeholder:text-fd-muted-foreground focus:border-fd-primary focus:outline-none"
          />
        </div>
      </div>

      <div className="max-h-[420px] overflow-auto">
        {view === "tests" ? (
          <table className="m-0 w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-fd-muted/95 backdrop-blur">
              <tr>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  Test ID
                </th>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  Name
                </th>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  Units
                </th>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  LOINC
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredTests.map((test) => {
                const loinc = test.externalMappings
                  .filter((m) => m.coding.system.includes("loinc"))
                  .map((m) => m.coding.code);
                return (
                  <tr
                    key={test.id}
                    className="border-b border-fd-border/60 last:border-b-0"
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-fd-foreground">
                      {test.id}
                    </td>
                    <td className="px-3 py-2 text-fd-muted-foreground">
                      {test.names[0]?.text}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-fd-muted-foreground">
                      {test.supportedUnits.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-fd-muted-foreground">
                      {loinc.join(", ") || "—"}
                    </td>
                  </tr>
                );
              })}
              {filteredTests.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-6 text-center text-fd-muted-foreground"
                  >
                    No tests match "{query}".
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        ) : (
          <table className="m-0 w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-fd-muted/95 backdrop-blur">
              <tr>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  Biomarker ID
                </th>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  Name
                </th>
                <th className="border-b border-fd-border px-3 py-2 font-medium">
                  Description
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredBiomarkers.map((biomarker) => (
                <tr
                  key={biomarker.id}
                  className="border-b border-fd-border/60 last:border-b-0"
                >
                  <td className="px-3 py-2 font-mono text-[11px] text-fd-foreground">
                    {biomarker.id}
                  </td>
                  <td className="px-3 py-2 font-medium text-fd-foreground">
                    {biomarker.names[0]?.text}
                  </td>
                  <td className="px-3 py-2 text-fd-muted-foreground">
                    {biomarker.description}
                  </td>
                </tr>
              ))}
              {filteredBiomarkers.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-6 text-center text-fd-muted-foreground"
                  >
                    No biomarkers match "{query}".
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
