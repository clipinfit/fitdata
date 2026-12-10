export { stripUndefined } from "@fitdata/core";
export { convertQuantity, scaleNutrients } from "./calculations.js";
export { currentRecords } from "./history.js";
export type { JsonLinesStreamEvent, JsonLinesStreamOptions } from "./io.js";
export {
  documentHeader,
  parseDocument,
  parseJsonLines,
  parseJsonLinesStream,
  serializeDocument,
  serializeJsonLines,
  serializeJsonLinesStream,
} from "./io.js";
export { metrics } from "./registry.js";
export type {
  DefinitionReference,
  EntityReference,
  FitDataDocument,
  FitDataDocumentHeader,
  FitDataRecord,
  MetricAmount,
  Quantity,
  RecordReference,
  WireDocument,
  WireRecord,
} from "./schema.js";
export {
  documentHeaderSchema,
  documentSchema,
  domainVersionsSchema,
  FORMAT_VERSION,
  LIMITS,
  recordIdSchema,
  recordSchema,
  SUPPORTED_FORMAT_VERSIONS,
  subjectIdSchema,
} from "./schema.js";
export type {
  Issue,
  ProfileValidator,
  Result,
  ValidateDocumentOptions,
  ValidateRecordOptions,
} from "./validate.js";
export {
  EMPTY_LAB_REGISTRY,
  SUPPORTED_PROFILES,
  validateDocument,
  validateRecord,
} from "./validate.js";
export {
  validateDocumentCore,
  validateRecordCore,
} from "./validate-document.js";
