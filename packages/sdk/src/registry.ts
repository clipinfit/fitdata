import type { MetricRegistry } from "@fitdata/core";
import { fitnessMetrics } from "@fitdata/fitness";

// M1 composes the shared and training vocabularies with legacy domain rules.
export const metrics: MetricRegistry = {
  ...fitnessMetrics,
  "fitdata:energy_intake": { units: ["kcal", "kJ"], minimum: 0 },
  "fitdata:protein": { units: ["g"], minimum: 0 },
  "fitdata:carbohydrate": { units: ["g"], minimum: 0 },
  "fitdata:fat": { units: ["g"], minimum: 0 },
  "fitdata:fibre": { units: ["g"], minimum: 0 },
  "fitdata:sugar": { units: ["g"], minimum: 0 },
  "fitdata:salt": { units: ["g", "mg"], minimum: 0 },
  "fitdata:sodium": { units: ["g", "mg"], minimum: 0 },
  "strava:calories": { units: ["kcal"], minimum: 0 },
  "convex-wearables:energy_burned": { units: ["kcal"], minimum: 0 },
  "clipin:recorded_weight": { units: ["kg"], minimum: 0 },
};
