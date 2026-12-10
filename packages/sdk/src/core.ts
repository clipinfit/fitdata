export { stripUndefined } from "@fitdata/core";
export { convertQuantity, scaleNutrients } from "./calculations.js";
export { currentRecords } from "./history.js";
export type {
  JsonLinesStreamEvent,
  JsonLinesStreamOptions,
} from "./io-core.js";
export {
  documentHeader,
  parseDocumentCore as parseDocument,
  parseJsonLinesCore as parseJsonLines,
  parseJsonLinesStreamCore as parseJsonLinesStream,
  serializeDocument,
  serializeJsonLines,
  serializeJsonLinesStream,
} from "./io-core.js";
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
} from "./validate-document.js";
export {
  EMPTY_LAB_REGISTRY,
  error,
  inspectJson,
  SUPPORTED_PROFILES,
  validateDocumentCore,
  validateRecordCore,
} from "./validate-document.js";
