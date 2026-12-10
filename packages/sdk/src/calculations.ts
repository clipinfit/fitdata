import { z } from "zod";
import { metricAmountSchema } from "./schema.js";
import { error, type Result } from "./validate-document.js";

export { convertQuantity } from "@fitdata/core";

const scaleSchema = z.strictObject({
  nutrients: z.array(metricAmountSchema),
  basis: z.strictObject({
    amount: z.number().positive(),
    unit: z.enum(["g", "mL", "serving"]),
  }),
  consumed: z.strictObject({
    amount: z.number().positive(),
    unit: z.enum(["g", "mL", "serving"]),
  }),
});
export function scaleNutrients(input: unknown): Result<{
  nutrients: z.output<typeof metricAmountSchema>[];
  method: "fitdata:nutrient_scaling@1";
}> {
  const parsed = scaleSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: [
        error(
          "invalid_portion",
          "",
          "Expected positive portions and nutrient quantities.",
        ),
      ],
    };
  const { nutrients, basis, consumed } = parsed.data;
  if (basis.unit !== consumed.unit)
    return {
      ok: false,
      issues: [
        error(
          "portion_conversion_required",
          "",
          "Supply a known equivalent portion before scaling between units.",
        ),
      ],
    };
  const scaled = nutrients.map((n) => ({
    ...n,
    value: (Number(n.value) * consumed.amount) / basis.amount,
  }));
  if (scaled.some((n) => !Number.isFinite(n.value) || n.value < 0))
    return {
      ok: false,
      issues: [
        error(
          "numeric_range",
          "",
          "Scaled nutrients must be finite and non-negative.",
        ),
      ],
    };
  return {
    ok: true,
    value: { nutrients: scaled, method: "fitdata:nutrient_scaling@1" },
    issues: [],
  };
}
