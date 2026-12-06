# Third-party assets

Every asset that Vegas did not create itself, with its source, version and licence. Add a row before adding an
asset; `tests/assets.test.ts` fails if a served font or emoji file is missing from this list. Approved by the
owner on 2026-12-04 for the Counter design system (`docs/design-system/`).

## Fonts

| File (served from `apps/web/public/fonts/`) | Source | Version | Licence |
|---|---|---|---|
| `Geist-Variable.woff2` (`Geist[wght].woff2`, weights 100–900) | Vercel, official release `geist-font-v1.9.2.zip` from https://github.com/vercel/geist-font/releases/tag/v1.9.2 | 1.9.2 | SIL Open Font License 1.1 (`OFL.txt` alongside) |
| `GeistMono-Variable.woff2` (`GeistMono[wght].woff2`, weights 100–900) | same release | 1.9.2 | SIL Open Font License 1.1 (`OFL.txt` alongside) |

The OFL allows bundling and self-hosting; the fonts are not sold on their own and keep their names.

SHA-256: `Geist-Variable.woff2` 3626eba547294501c8a4d662c7d9ea3b49734409a4c5a1ccf12fa86429b1687e,
`GeistMono-Variable.woff2` 5d93ee62680bbec1abc5405c2658311f9396f6f9a821ef8551ec463887e600d4.

## Emoji

Microsoft Fluent Emoji, **Flat** style, from https://github.com/microsoft/fluentui-emoji at commit
`1ffb34c752ecf5d402f04cfb4b392c77f57c54bc`. MIT License, Copyright (c) Microsoft Corporation (`LICENSE` alongside in
`apps/web/public/emoji/`). Skin-tone emoji use the Default tone. Files are unmodified.

| File (served from `apps/web/public/emoji/`) | Fluent asset | Used for |
|---|---|---|
| `thumbs-up.svg` | Thumbs up / Default / Flat | Reaction |
| `tears-of-joy.svg` | Face with tears of joy / Flat | Reaction |
| `open-mouth.svg` | Face with open mouth / Flat | Reaction |
| `loudly-crying.svg` | Loudly crying face / Flat | Reaction |
| `fire.svg` | Fire / Flat | Reaction |
| `clapping.svg` | Clapping hands / Default / Flat | Reaction |
| `folded-hands.svg` | Folded hands / Default / Flat | Reaction |
| `clown.svg` | Clown face / Flat | Reaction |
| `pizza.svg` | Pizza / Flat | Chat |

## Libraries under a non-open-source licence

Code libraries are recorded in `docs/technical-decisions.md`; the ones below are also listed here because their
licence is not an open-source licence.

| Package | Version | Licence | Notes |
|---|---|---|---|
| `gsap` (GreenSock Animation Platform), `apps/web` only | 3.15.1 (exact pin, released 2026-11-04) | Webflow "Standard 'No Charge' GSAP License", effective 2025-04-30, last modified 2025-05-30, https://gsap.com/standard-license | Commercial use permitted at no charge, plugins included; no attribution required; keep its proprietary notices. Prohibited: tools that build visual no-code animations competing with Webflow (not Vegas). Webflow may amend the licence (earlier versions keep their terms) or revoke it for non-compliance; we pin 3.15.1 and keep all use behind `lib/motion.ts` (ADR 0004, TD-021). |

## Not third-party

- The Vegas mark (variation C) and lockups in `docs/design-system/icons/` (served copies in `apps/web/public/icons/`)
  are original, made for Vegas.
- Interface icons are the original line icons in `docs/design-system/foundations.md` §5.
