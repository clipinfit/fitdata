import {
  findLabTestsByLoinc,
  getBiomarker,
  getLabTest,
  validateHealthRecord,
  validateLabReportGraph,
} from "../src/index.js";
import { canonicalLabRegistry } from "../src/lab-registry.js";

// Bind the canonical lab registry the way the fitdata SDK does by default.
const labRegistry = canonicalLabRegistry;

export { canonicalLabRegistry };
export const validateLab = (input: unknown) =>
  validateHealthRecord(input, { labRegistry });
export const validateReport = (input: unknown) =>
  validateLabReportGraph(input, { labRegistry });
export const findByLoinc = (code: string) =>
  findLabTestsByLoinc(code, labRegistry);
export const biomarker = (ref: { id: string; version: string }) =>
  getBiomarker(ref, labRegistry);
export const labTest = (ref: { id: string; version: string }) =>
  getLabTest(ref, labRegistry);
