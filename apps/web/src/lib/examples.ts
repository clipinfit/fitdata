import completeReportExample from "../../../../examples/domains/health/complete-report.json";
import glucoseResultExample from "../../../../examples/domains/health/glucose-result.json";
import foodIntakeExample from "../../../../examples/domains/nutrition/food-intake.json";
import mealExample from "../../../../examples/domains/nutrition/meal.json";
import fitnessExample from "../../../../examples/fitness.json";
import historyExample from "../../../../examples/history.json";
import wearablesExample from "../../../../examples/wearables.json";

export type ExamplePreset = {
  id: string;
  label: string;
  category: "document" | "health" | "fitness" | "nutrition";
  description: string;
  relativePath: string;
  json: string;
};

const EXAMPLES_BY_PATH: Record<string, unknown> = {
  "examples/wearables.json": wearablesExample,
  "examples/domains/health/glucose-result.json": glucoseResultExample,
  "examples/domains/health/complete-report.json": completeReportExample,
  "examples/fitness.json": fitnessExample,
  "examples/domains/nutrition/food-intake.json": foodIntakeExample,
  "examples/domains/nutrition/meal.json": mealExample,
  "examples/history.json": historyExample,
};

const PRESET_DEFS: Omit<ExamplePreset, "json">[] = [
  {
    id: "wearables",
    label: "Wearables & sleep document",
    category: "document",
    description:
      "Wearable observations, sampled time-series, daily summary, activity workout, and sleep stages.",
    relativePath: "examples/wearables.json",
  },
  {
    id: "lab-glucose",
    label: "Lab glucose result",
    category: "health",
    description:
      "Standalone health.lab_result mapped to the canonical LOINC glucose test with source-owned reference range.",
    relativePath: "examples/domains/health/glucose-result.json",
  },
  {
    id: "lab-complete-report",
    label: "Complete lab report",
    category: "health",
    description:
      "Closed FitData document with 22 blood & urine results across 8 panels, censored values, and missing cells.",
    relativePath: "examples/domains/health/complete-report.json",
  },
  {
    id: "fitness",
    label: "Fitness document",
    category: "fitness",
    description:
      "Closed document with a step-based routine, timeline routine with ramps/cues, performed workout, and FTP threshold.",
    relativePath: "examples/fitness.json",
  },
  {
    id: "nutrition-intake",
    label: "Nutrition food intake",
    category: "nutrition",
    description:
      "Standalone nutrition.intake with an embedded yogurt food snapshot, 1.5 small pots, and calculated scaling.",
    relativePath: "examples/domains/nutrition/food-intake.json",
  },
  {
    id: "nutrition-meal",
    label: "Nutrition meal",
    category: "nutrition",
    description:
      "Standalone nutrition.meal grouping exact food and quick-nutrient intake revisions.",
    relativePath: "examples/domains/nutrition/meal.json",
  },
  {
    id: "history",
    label: "History & tombstones",
    category: "document",
    description:
      "Document demonstrating revision updates and core.tombstone deletion semantics.",
    relativePath: "examples/history.json",
  },
];

export function loadExamplePresets(): ExamplePreset[] {
  return PRESET_DEFS.map((preset) => ({
    ...preset,
    json: readRepoExample(preset.relativePath),
  }));
}

export function readRepoExample(relativePath: string): string {
  const data = EXAMPLES_BY_PATH[relativePath];
  if (!data) {
    throw new Error(`Unknown repository example: ${relativePath}`);
  }
  return JSON.stringify(data, null, 2);
}
