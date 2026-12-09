import { canonicalLabRegistry } from "@fitdata/health/lab-registry";
import type { FitDataDocument, FitDataRecord } from "./schema.js";
import {
  type Result,
  type ValidateDocumentOptions,
  type ValidateRecordOptions,
  validateDocumentCore,
  validateRecordCore,
} from "./validate-document.js";

export type {
  Issue,
  ProfileValidator,
  Result,
  ValidateDocumentOptions,
  ValidateRecordOptions,
} from "./validate-document.js";
export {
  EMPTY_LAB_REGISTRY,
  error,
  inspectJson,
  SUPPORTED_PROFILES,
} from "./validate-document.js";

/** Validate a single standalone FitData record across all composed domains. */
export function validateRecord(
  input: unknown,
  options: ValidateRecordOptions = {},
): Result<FitDataRecord> {
  return validateRecordCore(input, {
    ...options,
    labRegistry: options.labRegistry ?? canonicalLabRegistry,
  });
}

/** Validate a full FitData document across all composed domains and profiles. */
export function validateDocument(
  input: unknown,
  options: ValidateDocumentOptions = {},
): Result<FitDataDocument> {
  return validateDocumentCore(input, {
    ...options,
    labRegistry: options.labRegistry ?? canonicalLabRegistry,
  });
}
