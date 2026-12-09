import type { FitDataRecord } from "../src/index.js";
import { recordIdSchema, subjectIdSchema } from "../src/index.js";

const subject = subjectIdSchema.parse("demo:athlete");
const recordId = recordIdSchema.parse("demo:record");
// @ts-expect-error Subject IDs and record IDs are different domain values.
const invalid: typeof recordId = subject;
void invalid;
function quantity(
  record: Extract<FitDataRecord, { kind: "core.measurement" }>,
) {
  if (record.value.kind === "category") {
    // @ts-expect-error Categorical values do not carry quantity units.
    return record.value.unit;
  }
  return null;
}
void quantity;
