import {
  createDocumentIo,
  documentHeader,
  type JsonLinesStreamEvent,
  type JsonLinesStreamOptions,
  serializeDocument,
  serializeJsonLines,
  serializeJsonLinesStream,
} from "./io-core.js";
import { validateDocument, validateRecord } from "./validate.js";

const defaultIo = createDocumentIo({ validateDocument, validateRecord });

export type { JsonLinesStreamEvent, JsonLinesStreamOptions };
export const parseDocument = defaultIo.parseDocument;
export const parseJsonLines = defaultIo.parseJsonLines;
export const parseJsonLinesStream = defaultIo.parseJsonLinesStream;
export {
  documentHeader,
  serializeDocument,
  serializeJsonLines,
  serializeJsonLinesStream,
};
