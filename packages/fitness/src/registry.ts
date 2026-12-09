import { type MetricRegistry, measurementMetrics } from "@fitdata/core";

export const fitnessMetrics: MetricRegistry = {
  ...measurementMetrics,
  "fitdata:repetitions": { units: ["1"], minimum: 0, integer: true },
};
