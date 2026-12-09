import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://fitdata.dev"),
  title: {
    default:
      "FitData — Open Specification for Portable Health, Fitness & Nutrition Data",
    template: "%s | FitData",
  },
  description:
    "Draft specification, JSON Schemas, TypeScript validators, and offline mappers for portable health, fitness, and nutrition data, including wearables, sleep, and lab results.",
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "16x16 32x32 48x48" }],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "FitData — Portable Health, Fitness & Nutrition Data Specification",
    description:
      "Uniform domain.noun entities, optional ownership, JSON/JSONL interchange, and offline provider mappers.",
    url: "https://fitdata.dev",
    siteName: "FitData",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "FitData — One open format for health, fitness, and nutrition data",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FitData — Portable Health, Fitness & Nutrition Data Specification",
    description:
      "Uniform domain.noun entities, optional ownership, JSON/JSONL interchange, and offline provider mappers.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  );
}
