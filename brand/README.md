# FitData Brand Assets

Canonical vector marks, tiles, lockups, and avatar assets for FitData using the **Open Seam** emblem.

## Colors

| Token | Hex | Surface |
| --- | --- | --- |
| Primary emerald (light) | `#059669` | Light surfaces, app tile backgrounds |
| Primary emerald (dark) | `#10B981` | Dark surfaces |
| Bright accent | `#34D399` | Highlights on dark surfaces |
| Neutral dark | `#0A0A0A` | Dark backgrounds, black monochrome |
| Neutral light | `#FFFFFF` / `#FAFAFA` | Light backgrounds, inverted marks |

## Source files (`brand/`)

| File | Variant | Use |
| --- | --- | --- |
| `fitdata-mark-light.svg` | Emerald `#059669` on transparent (`64×64`) | Light surfaces, docs, badges |
| `fitdata-mark-dark.svg` | Emerald `#10B981` on transparent (`64×64`) | Dark surfaces, docs, badges |
| `fitdata-mark-mono.svg` | `currentColor` on transparent (`64×64`) | Inline UI, themed embeds |
| `fitdata-mark-white.svg` | White `#FFFFFF` on transparent (`64×64`) | Dark or emerald containers |
| `fitdata-mark-black.svg` | Black `#0A0A0A` on transparent (`64×64`) | Print, monochrome light usage |
| `fitdata-tile-emerald.svg` | Rounded emerald tile with white mark (`64×64`) | App icon, favicon source |
| `fitdata-tile-dark.svg` | Rounded dark tile with emerald mark (`64×64`) | Dark badge / launcher icon |
| `fitdata-tile-light.svg` | Rounded white tile with emerald mark (`64×64`) | Light badge / launcher icon |
| `fitdata-lockup-light.svg` | Horizontal mark + `FitData` wordmark (`176×56`) | Light READMEs, slides, decks |
| `fitdata-lockup-dark.svg` | Horizontal mark + `FitData` wordmark (`176×56`) | Dark READMEs, slides, decks |
| `fitdata-avatar-512.png` | `512×512` opaque emerald square with white mark | GitHub org/repo avatar, npm, social |

## Web and docs assets (`apps/web/`)

| File | Spec | Purpose |
| --- | --- | --- |
| `apps/web/src/app/icon.svg` | Adaptive light/dark SVG (`64×64`) | Modern browser SVG favicon |
| `apps/web/public/favicon.ico` | Multi-size ICO (`16`, `32`, `48`) | Legacy & fallback browser favicon |
| `apps/web/public/apple-touch-icon.png` | `180×180` opaque PNG | iOS / Safari home screen icon |
| `apps/web/public/icon-192.png` | `192×192` rounded PNG | Web app manifest icon |
| `apps/web/public/icon-512.png` | `512×512` rounded PNG | High-res web app manifest icon |
| `apps/web/public/icon-maskable-512.png` | `512×512` safe-zone PNG | Android adaptive / maskable icon |
| `apps/web/public/site.webmanifest` | Web App Manifest | Browser install & theme metadata |
| `apps/web/public/og-image.png` | `1200×630` PNG | OpenGraph and Twitter social card |

## Guidelines

- Preserve the `64×64` viewBox so the built-in 8-unit optical margin stays intact.
- Keep both chevrons intact; do not stretch, outline, or add drop shadows.
- Use `fitdata-mark-light.svg` on light surfaces and `fitdata-mark-dark.svg` on dark surfaces.
