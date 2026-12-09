import type { recordIdSchema, subjectIdSchema } from "@fitdata/core";
import type {
  FitnessRecord,
  PerformedSet,
  PlannedSet,
  Workout,
} from "../src/index.js";

export function sharedIdentity(workout: Workout) {
  const id: ReturnType<typeof recordIdSchema.parse> = workout.id;
  const subject: ReturnType<typeof subjectIdSchema.parse> | undefined =
    workout.subject;
  // @ts-expect-error Record and subject identities are different shared brands.
  const invalid: ReturnType<typeof subjectIdSchema.parse> = id;
  return { id, subject, invalid };
}
export function stepTypes(planned: PlannedSet, performed: PerformedSet) {
  // @ts-expect-error A prescription is not a performed result.
  const invalid: PerformedSet = planned;
  return { performed, invalid };
}
export function recordKinds(record: FitnessRecord) {
  // @ts-expect-error Nutrition records do not belong to this domain union.
  const invalid: FitnessRecord["kind"] = "nutrition.food";
  return { record, invalid };
}
