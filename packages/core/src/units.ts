import { z } from "zod";
import type { ValidationResult } from "./index.js";

export const massUnitSchema = z.enum([
  "kg",
  "g",
  "mg",
  "ug",
  "[lb_av]",
  "[oz_av]",
]);
export const volumeUnitSchema = z.enum([
  "L",
  "mL",
  "[foz_us]",
  "[cup_us]",
  "[tbs_us]",
  "[tsp_us]",
  "[foz_br]",
  "[cup_m]",
  "[tbs_m]",
  "[tsp_m]",
]);
export const energyUnitSchema = z.enum(["kcal", "kJ", "J"]);
export type MassUnit = z.output<typeof massUnitSchema>;
export type VolumeUnit = z.output<typeof volumeUnitSchema>;

// UCUM case-sensitive codes. Scale and offset convert to the dimension's base.
// This is a reviewed subset, not a general UCUM expression parser.
export const unitDefinitions: Readonly<
  Record<
    string,
    Readonly<{
      dimension:
        | "mass"
        | "volume"
        | "energy"
        | "length"
        | "time"
        | "temperature"
        | "speed"
        | "pressure";
      scale: number;
      offset: number;
    }>
  >
> = Object.freeze({
  kg: { dimension: "mass", scale: 1000, offset: 0 },
  g: { dimension: "mass", scale: 1, offset: 0 },
  mg: { dimension: "mass", scale: 0.001, offset: 0 },
  ug: { dimension: "mass", scale: 0.000001, offset: 0 },
  "[lb_av]": { dimension: "mass", scale: 453.59237, offset: 0 },
  "[oz_av]": { dimension: "mass", scale: 28.349523125, offset: 0 },
  L: { dimension: "volume", scale: 1000, offset: 0 },
  mL: { dimension: "volume", scale: 1, offset: 0 },
  "[foz_us]": { dimension: "volume", scale: 29.5735295625, offset: 0 },
  "[cup_us]": { dimension: "volume", scale: 236.5882365, offset: 0 },
  "[tbs_us]": { dimension: "volume", scale: 14.78676478125, offset: 0 },
  "[tsp_us]": { dimension: "volume", scale: 4.92892159375, offset: 0 },
  "[foz_br]": { dimension: "volume", scale: 28.4130625, offset: 0 },
  "[cup_m]": { dimension: "volume", scale: 240, offset: 0 },
  "[tbs_m]": { dimension: "volume", scale: 15, offset: 0 },
  "[tsp_m]": { dimension: "volume", scale: 5, offset: 0 },
  kcal: { dimension: "energy", scale: 4.184, offset: 0 },
  kJ: { dimension: "energy", scale: 1, offset: 0 },
  J: { dimension: "energy", scale: 0.001, offset: 0 },
  mm: { dimension: "length", scale: 0.001, offset: 0 },
  cm: { dimension: "length", scale: 0.01, offset: 0 },
  m: { dimension: "length", scale: 1, offset: 0 },
  km: { dimension: "length", scale: 1000, offset: 0 },
  "[in_i]": { dimension: "length", scale: 0.0254, offset: 0 },
  "[ft_i]": { dimension: "length", scale: 0.3048, offset: 0 },
  "[yd_i]": { dimension: "length", scale: 0.9144, offset: 0 },
  "[mi_i]": { dimension: "length", scale: 1609.344, offset: 0 },
  ms: { dimension: "time", scale: 0.001, offset: 0 },
  s: { dimension: "time", scale: 1, offset: 0 },
  min: { dimension: "time", scale: 60, offset: 0 },
  h: { dimension: "time", scale: 3600, offset: 0 },
  d: { dimension: "time", scale: 86400, offset: 0 },
  Cel: { dimension: "temperature", scale: 1, offset: 273.15 },
  K: { dimension: "temperature", scale: 1, offset: 0 },
  "[degF]": {
    dimension: "temperature",
    scale: 5 / 9,
    offset: 273.15 - (32 * 5) / 9,
  },
  "m/s": { dimension: "speed", scale: 1, offset: 0 },
  "km/h": { dimension: "speed", scale: 1000 / 3600, offset: 0 },
  "[mi_i]/h": { dimension: "speed", scale: 1609.344 / 3600, offset: 0 },
  "mm[Hg]": { dimension: "pressure", scale: 0.133322387415, offset: 0 },
  kPa: { dimension: "pressure", scale: 1, offset: 0 },
});
for (const definition of Object.values(unitDefinitions))
  Object.freeze(definition);

const conversionSchema = z.strictObject({
  value: z.number(),
  from: z.string(),
  to: z.string(),
});

/** Derived IEEE-754 value. Keep the original quantity alongside the result. */
export function convertQuantity(input: unknown): ValidationResult<{
  value: number;
  unit: string;
  method: "fitdata:unit_conversion@1";
}> {
  const parsed = conversionSchema.safeParse(input);
  if (!parsed.success)
    return failure(
      "invalid_conversion",
      "Expected a finite numeric value and source/destination units.",
    );
  const { value, from, to } = parsed.data;
  const source = Object.hasOwn(unitDefinitions, from)
    ? unitDefinitions[from]
    : undefined;
  const destination = Object.hasOwn(unitDefinitions, to)
    ? unitDefinitions[to]
    : undefined;
  if (!source || !destination || source.dimension !== destination.dimension)
    return failure(
      "incompatible_units",
      "Units are unknown or have different dimensions.",
    );
  // Avoid needless rounding for an identity conversion.
  const output =
    from === to
      ? value
      : (value * source.scale + source.offset - destination.offset) /
        destination.scale;
  if (
    !Number.isFinite(output) ||
    (output === 0 && value !== 0 && source.offset === destination.offset)
  )
    return failure("numeric_range", "Conversion overflowed or underflowed.");
  if (
    (Number.isInteger(value) && !Number.isSafeInteger(value)) ||
    (Number.isInteger(output) && !Number.isSafeInteger(output))
  )
    return failure(
      "numeric_range",
      "Conversion exceeds safe numeric integer precision.",
    );
  return {
    ok: true,
    value: { value: output, unit: to, method: "fitdata:unit_conversion@1" },
    issues: [],
  };
}

function failure(code: string, message: string): ValidationResult<never> {
  return {
    ok: false,
    issues: [{ code, path: "", message, severity: "error" }],
  };
}
