import { CANONICAL_NUTRIENT_VERSION } from "@fitdata/nutrition";
import { z } from "zod";
import { error } from "../validate-document.js";
import {
  type MappingContext,
  mapBatch,
  mapperVersion,
  sourceResidue,
} from "./shared.js";

const offProductSchema = z.looseObject({
  code: z.string().min(1),
  product_name: z.string().min(1),
  brands: z.string().optional(),
  lang: z.string().optional(),
  rev: z.union([z.int().positive(), z.string().min(1)]).optional(),
  last_modified_t: z
    .union([z.int().nonnegative(), z.string().min(1)])
    .optional(),
  nutrition_data_per: z.enum(["100g", "100ml", "serving"]).optional(),
  serving_size: z.string().optional(),
  serving_quantity: z.union([z.number(), z.string()]).optional(),
  serving_quantity_unit: z.enum(["g", "ml", "mL"]).optional(),
  allergens_tags: z.array(z.string()).optional(),
  traces_tags: z.array(z.string()).optional(),
  nutriments: z.record(z.string(), z.unknown()).optional(),
});

const offNutrients: ReadonlyArray<{
  key: string;
  id: string;
  unit: string;
}> = [
  { key: "energy-kcal_100g", id: "fitdata:energy_intake", unit: "kcal" },
  { key: "proteins_100g", id: "fitdata:protein", unit: "g" },
  { key: "carbohydrates_100g", id: "fitdata:carbohydrate", unit: "g" },
  { key: "fat_100g", id: "fitdata:fat", unit: "g" },
  { key: "saturated-fat_100g", id: "fitdata:fat_saturated", unit: "g" },
  { key: "fiber_100g", id: "fitdata:fibre", unit: "g" },
  { key: "sugars_100g", id: "fitdata:sugar", unit: "g" },
  { key: "salt_100g", id: "fitdata:salt", unit: "g" },
  { key: "sodium_100g", id: "fitdata:sodium", unit: "g" },
];

function cleanOffTag(tag: string): string {
  const stripped = tag
    .replace(/^[a-z]{2}:/i, "")
    .replace(/[^A-Za-z0-9_.-]/g, "_");
  return `openfoodfacts:${stripped || "unknown"}`;
}

/** Deterministic 64-bit FNV-1a content digest for immutable food snapshot versioning. */
function fnv1a64Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const b of bytes) {
    hash ^= BigInt(b);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * Pinned Open Food Facts API v3.6 product adapter.
 * Emits versioned nutrition.food records with explicit composition basis, allergens,
 * and immutable snapshot versioning (caller override, source rev/timestamp, or content digest).
 */
export function mapOpenFoodFactsProducts(
  input: unknown,
  context: MappingContext,
) {
  return mapBatch({
    input,
    context,
    provider: "openfoodfacts",
    mapper: "openfoodfacts_v3_6",
    schema: offProductSchema,
    convert: (p, tools, original) => {
      const lang = p.lang && p.lang.length >= 2 ? p.lang : "en";
      const nutriments = p.nutriments ?? {};
      const nutrients = [];
      for (const spec of offNutrients) {
        const raw = nutriments[spec.key];
        const val =
          typeof raw === "number"
            ? raw
            : typeof raw === "string" && raw.trim()
              ? Number(raw)
              : undefined;
        if (val !== undefined && Number.isFinite(val) && val >= 0) {
          nutrients.push({
            nutrient: { id: spec.id, version: CANONICAL_NUTRIENT_VERSION },
            value: {
              kind: "quantity" as const,
              comparator: "=" as const,
              value: val,
              unit: spec.unit,
            },
            method: "label" as const,
          });
        }
      }
      if (!nutrients.length) {
        tools.issue(
          error(
            "missing_nutriments",
            "/nutriments",
            "Open Food Facts product has no supported numeric 100g/100ml nutriments.",
          ),
        );
        return [];
      }

      const isVolume = p.nutrition_data_per === "100ml";
      const basis = isVolume
        ? { kind: "volume" as const, amount: 100, unit: "mL" as const }
        : { kind: "mass" as const, amount: 100, unit: "g" as const };

      const servingQty =
        typeof p.serving_quantity === "number"
          ? p.serving_quantity
          : typeof p.serving_quantity === "string"
            ? Number(p.serving_quantity)
            : undefined;
      const servingUnit =
        p.serving_quantity_unit === "ml" || p.serving_quantity_unit === "mL"
          ? "mL"
          : "g";
      const servings =
        servingQty !== undefined &&
        Number.isFinite(servingQty) &&
        servingQty > 0
          ? [
              {
                id: "label-serving",
                names: [{ language: lang, text: p.serving_size ?? "Serving" }],
                amount: 1,
                compositionIds: ["as-sold-100"],
                equivalent:
                  servingUnit === "mL"
                    ? {
                        kind: "volume" as const,
                        amount: servingQty,
                        unit: "mL" as const,
                      }
                    : {
                        kind: "mass" as const,
                        amount: servingQty,
                        unit: "g" as const,
                      },
              },
            ]
          : [];

      const contains = (p.allergens_tags ?? []).map(cleanOffTag);
      const mayContain = (p.traces_tags ?? []).map(cleanOffTag);

      const contentDigest = fnv1a64Hex(
        JSON.stringify({
          code: p.code,
          name: p.product_name,
          brands: p.brands ?? null,
          basis,
          servings,
          nutrients,
          contains,
          mayContain,
        }),
      );
      const snapshotVersion =
        tools.context.definitionVersion ??
        (p.rev !== undefined
          ? `rev-${String(p.rev)}`
          : p.last_modified_t !== undefined
            ? `t-${String(p.last_modified_t)}`
            : `sha-${contentDigest}`);

      return [
        {
          kind: "nutrition.food",
          id: `openfoodfacts:${encodeURIComponent(p.code)}`,
          version: snapshotVersion,
          recordedAt: context.importedAt,
          provenance: {
            kind: "imported",
            source: { provider: "openfoodfacts", externalId: p.code },
            mapper: {
              id: "fitdata:openfoodfacts_v3_6",
              version: mapperVersion,
            },
          },
          names: [{ language: lang, text: p.product_name }],
          foodType: "branded",
          ...(p.brands ? { brand: p.brands } : {}),
          identifiers: [
            { system: "urn:gs1:gtin", code: p.code, display: "Barcode" },
          ],
          sources: [
            {
              system: "https://world.openfoodfacts.org/api/v3.6",
              id: p.code,
              version: snapshotVersion,
              retrievedAt: context.importedAt,
            },
          ],
          servings,
          compositions: [
            {
              id: "as-sold-100",
              state: "as_sold",
              basis,
              nutrients,
            },
          ],
          ...(contains.length || mayContain.length
            ? {
                allergens: {
                  contains,
                  ...(mayContain.length ? { mayContain } : {}),
                },
              }
            : {}),
          ...(tools.context.sourceRetention !== "omit"
            ? {
                extensions: {
                  "openfoodfacts:source": sourceResidue(original, tools.issue),
                },
              }
            : {}),
        },
      ];
    },
  });
}
