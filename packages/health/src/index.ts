// The canonical lab registry is exported from @fitdata/health/lab-registry so
// the package root stays free of packaged reference data.
export { ANALYTE_MOLAR_MASS, convertLabConcentration } from "./conversions.js";
export * from "./registry.js";
export { checkLabResultSpecimen, validateLabReportGraph } from "./report.js";
export * from "./schema.js";
export type { HealthCheckContext } from "./validate.js";
export { checkHealthRecord, validateHealthRecord } from "./validate.js";
