import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { FitDataBrand } from "@/components/fitdata-brand";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2 font-semibold">
          <FitDataBrand />
          <span className="rounded-full border border-fd-border bg-fd-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-fd-muted-foreground">
            beta
          </span>
        </span>
      ),
      url: "/",
    },
    githubUrl: "https://github.com/clipinfit/fitdata",
    links: [
      {
        text: "Docs",
        url: "/docs",
        active: "nested-url",
      },
      {
        text: "Specification",
        url: "/docs/spec",
        active: "nested-url",
      },
      {
        text: "Validator",
        url: "/validator",
        active: "url",
      },
      {
        text: "Schemas",
        url: "/docs/sdk/schemas",
        active: "url",
      },
    ],
  };
}
