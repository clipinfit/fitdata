/**
 * Canonical FitData fitness code constants.
 * Provided as convenience values; schemas accept any valid namespaced `codeSchema`.
 */
export const FITNESS_SPORTS = {
  indoor_cycling: "fitdata:indoor_cycling",
  cycling: "fitdata:cycling",
  running: "fitdata:running",
  walking: "fitdata:walking",
  swimming: "fitdata:swimming",
  rowing: "fitdata:rowing",
  strength: "fitdata:strength",
  hiit: "fitdata:hiit",
  yoga: "fitdata:yoga",
  pilates: "fitdata:pilates",
  mobility: "fitdata:mobility",
  other: "fitdata:other",
} as const;

export const FITNESS_TARGET_BASES = {
  max_hr: "fitdata:max_hr",
  hrr: "fitdata:hrr",
  lthr: "fitdata:lthr",
  ftp: "fitdata:ftp",
  one_rm: "fitdata:1rm",
  threshold_pace: "fitdata:threshold_pace",
} as const;

export const FITNESS_METRICS = {
  heart_rate: "fitdata:heart_rate",
  heart_rate_max: "fitdata:heart_rate_max",
  cadence: "fitdata:cadence",
  power: "fitdata:power",
  pace: "fitdata:pace",
  speed: "fitdata:speed",
  duration: "fitdata:duration",
  distance: "fitdata:distance",
  repetitions: "fitdata:repetitions",
} as const;

export const FITNESS_LEVELS = {
  beginner: "fitdata:beginner",
  intermediate: "fitdata:intermediate",
  advanced: "fitdata:advanced",
} as const;

export type FitnessSportCode =
  (typeof FITNESS_SPORTS)[keyof typeof FITNESS_SPORTS];
export type FitnessTargetBasisCode =
  (typeof FITNESS_TARGET_BASES)[keyof typeof FITNESS_TARGET_BASES];
export type FitnessMetricCode =
  (typeof FITNESS_METRICS)[keyof typeof FITNESS_METRICS];
export type FitnessLevelCode =
  (typeof FITNESS_LEVELS)[keyof typeof FITNESS_LEVELS];
