import {
  NUTRITION_SCHEMA_VERSION,
  type Nutrient,
  nutrientSchema,
} from "./schema.js";

/** Independent content version for canonical FitData nutrient definitions. */
export const CANONICAL_NUTRIENT_VERSION = "1";

export type NutrientRegistry = Readonly<{
  version: string;
  nutrients: readonly Nutrient[];
}>;

function def(
  id: string,
  en: string,
  es: string,
  definition: string,
  quantityKind: Nutrient["quantityKind"],
  preferredUnit: string,
  externalCodes: Nutrient["externalCodes"],
): Nutrient {
  return nutrientSchema.parse({
    kind: "nutrition.nutrient",
    id,
    version: CANONICAL_NUTRIENT_VERSION,
    schemaVersion: NUTRITION_SCHEMA_VERSION,
    names: [
      { language: "en", text: en },
      { language: "es", text: es },
    ],
    definition,
    quantityKind,
    preferredUnit,
    externalCodes,
  });
}

const INF = "https://www.fao.org/infoods";
const OFF = "https://world.openfoodfacts.org";

export const canonicalNutrientRegistry: Readonly<{
  version: typeof NUTRITION_SCHEMA_VERSION;
  nutrients: readonly Nutrient[];
}> = Object.freeze({
  version: NUTRITION_SCHEMA_VERSION,
  nutrients: Object.freeze([
    def(
      "fitdata:energy_intake",
      "Energy",
      "Energía",
      "Metabolizable food energy.",
      "energy",
      "kcal",
      [
        { system: INF, code: "ENERC", display: "Energy" },
        { system: OFF, code: "energy-kcal", display: "Energy (kcal)" },
      ],
    ),
    def(
      "fitdata:protein",
      "Protein",
      "Proteínas",
      "Total dietary protein.",
      "mass",
      "g",
      [
        { system: INF, code: "PROCNT", display: "Protein, total" },
        { system: OFF, code: "proteins", display: "Proteins" },
      ],
    ),
    def(
      "fitdata:carbohydrate",
      "Carbohydrate",
      "Hidratos de carbono",
      "Total carbohydrate as reported by the source.",
      "mass",
      "g",
      [
        { system: INF, code: "CHOCDF", display: "Carbohydrate, by difference" },
        { system: OFF, code: "carbohydrates", display: "Carbohydrates" },
      ],
    ),
    def(
      "fitdata:carbohydrate_available",
      "Available carbohydrate",
      "Hidratos de carbono disponibles",
      "Digestible carbohydrate excluding dietary fibre.",
      "mass",
      "g",
      [{ system: INF, code: "CHOAVL", display: "Carbohydrate, available" }],
    ),
    def(
      "fitdata:fat",
      "Total fat",
      "Grasas",
      "Total dietary lipids.",
      "mass",
      "g",
      [
        { system: INF, code: "FAT", display: "Fat, total" },
        { system: OFF, code: "fat", display: "Fat" },
      ],
    ),
    def(
      "fitdata:fat_saturated",
      "Saturated fat",
      "Grasas saturadas",
      "Total saturated fatty acids.",
      "mass",
      "g",
      [
        { system: INF, code: "FASAT", display: "Fatty acids, total saturated" },
        { system: OFF, code: "saturated-fat", display: "Saturated fat" },
      ],
    ),
    def(
      "fitdata:fat_monounsaturated",
      "Monounsaturated fat",
      "Grasas monoinsaturadas",
      "Total monounsaturated fatty acids.",
      "mass",
      "g",
      [
        {
          system: INF,
          code: "FAMS",
          display: "Fatty acids, total monounsaturated",
        },
        {
          system: OFF,
          code: "monounsaturated-fat",
          display: "Monounsaturated fat",
        },
      ],
    ),
    def(
      "fitdata:fat_polyunsaturated",
      "Polyunsaturated fat",
      "Grasas poliinsaturadas",
      "Total polyunsaturated fatty acids.",
      "mass",
      "g",
      [
        {
          system: INF,
          code: "FAPU",
          display: "Fatty acids, total polyunsaturated",
        },
        {
          system: OFF,
          code: "polyunsaturated-fat",
          display: "Polyunsaturated fat",
        },
      ],
    ),
    def(
      "fitdata:fat_trans",
      "Trans fat",
      "Grasas trans",
      "Total trans fatty acids.",
      "mass",
      "g",
      [
        { system: INF, code: "FATRN", display: "Fatty acids, total trans" },
        { system: OFF, code: "trans-fat", display: "Trans fat" },
      ],
    ),
    def(
      "fitdata:fibre",
      "Dietary fibre",
      "Fibra alimentaria",
      "Total dietary fibre.",
      "mass",
      "g",
      [
        { system: INF, code: "FIBTG", display: "Fibre, total dietary" },
        { system: OFF, code: "fiber", display: "Fiber" },
      ],
    ),
    def(
      "fitdata:sugar",
      "Sugars",
      "Azúcares",
      "Total mono- and disaccharides.",
      "mass",
      "g",
      [
        { system: INF, code: "SUGAR", display: "Sugars, total" },
        { system: OFF, code: "sugars", display: "Sugars" },
      ],
    ),
    def(
      "fitdata:sugar_added",
      "Added sugars",
      "Azúcares añadidos",
      "Sugars added during processing or preparation.",
      "mass",
      "g",
      [{ system: INF, code: "SUGAD", display: "Sugars, added" }],
    ),
    def(
      "fitdata:salt",
      "Salt",
      "Sal",
      "Sodium chloride equivalent declared on labels. Do not silently substitute sodium.",
      "mass",
      "g",
      [{ system: OFF, code: "salt", display: "Salt" }],
    ),
    def(
      "fitdata:sodium",
      "Sodium",
      "Sodio",
      "Elemental sodium. Distinct from salt.",
      "mass",
      "mg",
      [
        { system: INF, code: "NA", display: "Sodium" },
        { system: OFF, code: "sodium", display: "Sodium" },
      ],
    ),
    def(
      "fitdata:potassium",
      "Potassium",
      "Potasio",
      "Dietary potassium.",
      "mass",
      "mg",
      [{ system: INF, code: "K", display: "Potassium" }],
    ),
    def(
      "fitdata:calcium",
      "Calcium",
      "Calcio",
      "Dietary calcium.",
      "mass",
      "mg",
      [{ system: INF, code: "CA", display: "Calcium" }],
    ),
    def("fitdata:iron", "Iron", "Hierro", "Dietary iron.", "mass", "mg", [
      { system: INF, code: "FE", display: "Iron" },
    ]),
    def(
      "fitdata:magnesium",
      "Magnesium",
      "Magnesio",
      "Dietary magnesium.",
      "mass",
      "mg",
      [{ system: INF, code: "MG", display: "Magnesium" }],
    ),
    def("fitdata:zinc", "Zinc", "Zinc", "Dietary zinc.", "mass", "mg", [
      { system: INF, code: "ZN", display: "Zinc" },
    ]),
    def(
      "fitdata:vitamin_a",
      "Vitamin A (RAE)",
      "Vitamina A",
      "Vitamin A as retinol activity equivalents.",
      "mass",
      "ug",
      [{ system: INF, code: "VITA_RAE", display: "Vitamin A, RAE" }],
    ),
    def(
      "fitdata:vitamin_c",
      "Vitamin C",
      "Vitamina C",
      "Ascorbic acid.",
      "mass",
      "mg",
      [{ system: INF, code: "VITC", display: "Vitamin C" }],
    ),
    def(
      "fitdata:vitamin_d",
      "Vitamin D",
      "Vitamina D",
      "Vitamin D (D2 + D3).",
      "mass",
      "ug",
      [{ system: INF, code: "VITD", display: "Vitamin D" }],
    ),
    def(
      "fitdata:vitamin_b12",
      "Vitamin B12",
      "Vitamina B12",
      "Cobalamin.",
      "mass",
      "ug",
      [{ system: INF, code: "VITB12", display: "Vitamin B12" }],
    ),
    def(
      "fitdata:folate",
      "Folate",
      "Folato",
      "Total dietary folate.",
      "mass",
      "ug",
      [{ system: INF, code: "FOL", display: "Folate, total" }],
    ),
    def(
      "fitdata:cholesterol",
      "Cholesterol",
      "Colesterol",
      "Dietary cholesterol.",
      "mass",
      "mg",
      [{ system: INF, code: "CHOLE", display: "Cholesterol" }],
    ),
    def(
      "fitdata:water",
      "Water",
      "Agua",
      "Dietary water / moisture.",
      "mass",
      "g",
      [{ system: INF, code: "WATER", display: "Water" }],
    ),
    def(
      "fitdata:alcohol",
      "Alcohol",
      "Alcohol",
      "Dietary ethanol.",
      "mass",
      "g",
      [{ system: INF, code: "ALC", display: "Alcohol" }],
    ),
    def(
      "fitdata:caffeine",
      "Caffeine",
      "Cafeína",
      "Dietary caffeine.",
      "mass",
      "mg",
      [{ system: INF, code: "CAFFN", display: "Caffeine" }],
    ),
  ]),
});

const byId = new Map(canonicalNutrientRegistry.nutrients.map((n) => [n.id, n]));

export function getCanonicalNutrient(
  id: string,
  version?: string,
): Nutrient | undefined {
  const found = byId.get(id);
  if (!found) return undefined;
  if (version !== undefined && found.version !== version) return undefined;
  return found;
}
