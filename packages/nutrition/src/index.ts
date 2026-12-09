export type { NutrientResolver } from "./food.js";
export { createFoodIntake } from "./intake.js";
export type { NutrientRegistry } from "./registry.js";
export {
  CANONICAL_NUTRIENT_VERSION,
  canonicalNutrientRegistry,
  getCanonicalNutrient,
} from "./registry.js";
export * from "./schema.js";
export {
  checkNutritionRecord,
  validateMealEntries,
  validateNutritionRecord,
} from "./validate.js";
