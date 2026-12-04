# Vegas icons — C / red in front

Source: approved C.svg. Card paths, stacking, colors and main scale retained. Both upright suits now share exactly 122 × 128 design units and mirrored bounding-box centers (449, 522) and (799, 522). Red #F20D20; white #F7F7F7; charcoal #111216.

## Install
Copy this `icons/` directory into your existing handoff or public assets folder. Example HTML when served at `/icons/`:

```html
<link rel="icon" href="/icons/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32x32.png">
<link rel="icon" type="image/svg+xml" sizes="any" href="/icons/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/icons/site.webmanifest">
```

Adaptive SVG: defaults to original charcoal tile; dark-mode media query changes only the tile to #25262B. Browser SVG media-query support varies. The ICO and PNG use the original tile in both themes. The adaptive SVG uses the regular artwork, not a guaranteed size-sensitive 16px override.

## 16 px decision
Decided by the product owner (2026-12-04): **no suits at 16 px; suits at 32 px and larger.**
- `favicon.ico` holds 16 px no suits, 32 and 48 px with suits. (It is the designer's `favicon-no-suits.ico`, renamed.)
- `favicon-16-no-suits.svg/png`: the 16 px drawing on its own, the same card silhouette without suits.
- The large-suits 16 px alternative was rejected and is not included.
- Browsers choose among icon links and don't reliably pick SVG artwork by displayed size, so the adaptive `favicon.svg` (with suits) may still be drawn at 16 px. Where the 16 px tab icon matters, serve `favicon.ico` or `favicon-16-no-suits.png` for that size.

## App icons
Apple touch and maskable assets have full-bleed opaque charcoal backgrounds. Maskable icons use a smaller mark to fit the centered safe-zone circle (radius 40% of icon width). The ordinary app icons retain C's tile. Manifest paths are relative to the manifest and `start_url` assumes a root deployment; change if needed.

## Top bar
Use `topbar-lockup-light.svg` on light surfaces and `topbar-lockup-dark.svg` on dark surfaces. No tile. Light mark has a 5-unit hairline on the white card (roughly 0.23 CSS px in the native lockup). Existing outlined Vegas wordmark from prior handoff retained as vector paths. Standalone mark SVGs included.

## Preview
`preview.png` uses actual raster sizes and a nearest-neighbor enlarged 16px view. Not captured from a live browser.
