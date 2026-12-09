import type { SVGProps } from "react";

export function FitDataMark({
  className = "size-6",
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      className={`${className} shrink-0 fill-current text-emerald-600 dark:text-emerald-500`}
      viewBox="0 0 64 64"
      {...props}
    >
      <path d="M32 8L56 32L50 38L32 20L25 27L19 21Z M32 56L8 32L14 26L32 44L39 37L45 43Z" />
    </svg>
  );
}

export function FitDataBrand() {
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold tracking-tight">
      <FitDataMark className="size-6" />
      FitData
    </span>
  );
}
