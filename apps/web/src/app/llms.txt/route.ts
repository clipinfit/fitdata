import { source } from "@/lib/source";

export const revalidate = false;

export async function GET() {
  const pages = source.getPages();
  const lines = [
    "# FitData",
    "",
    "> Open draft specification and TypeScript SDK for portable health, fitness, and nutrition data.",
    "",
    "## Machine-Readable Schemas",
    "",
    "- [FitData Unified Document Schema](https://fitdata.dev/schemas/fitdata.schema.json)",
    "- [Health Domain Schema](https://fitdata.dev/schemas/health.schema.json)",
    "- [Fitness Domain Schema](https://fitdata.dev/schemas/fitness.schema.json)",
    "- [Nutrition Domain Schema](https://fitdata.dev/schemas/nutrition.schema.json)",
    "- [Canonical Lab LOINC Registry](https://fitdata.dev/schemas/lab-registry.json)",
    "",
    "## Documentation",
    "",
    ...pages.map(
      (page) =>
        `- [${page.data.title}](https://fitdata.dev${page.url})${page.data.description ? `: ${page.data.description}` : ""}`,
    ),
    "",
    "## Full Bundle",
    "",
    "- [Full Markdown Documentation](https://fitdata.dev/llms-full.txt)",
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
