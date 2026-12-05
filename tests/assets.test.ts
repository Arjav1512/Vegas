/**
 * Self-hosted assets for the Counter design system: the served icons are the approved set from
 * docs/design-system/icons/, and every third-party asset ships with its licence (docs/asset-licenses.md).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PUBLIC = "apps/web/public";

describe("served assets", () => {
  it("icons are byte-identical to the approved set in docs/design-system/icons", () => {
    const served = readdirSync(`${PUBLIC}/icons`);
    expect(served.length).toBeGreaterThan(10);
    for (const f of served) expect(readFileSync(`${PUBLIC}/icons/${f}`).equals(readFileSync(`docs/design-system/icons/${f}`)), f).toBe(true);
  });

  it("the web manifest names Vegas and points at icons that exist", () => {
    const m = JSON.parse(readFileSync(`${PUBLIC}/icons/site.webmanifest`, "utf8")) as { name: string; icons: { src: string }[] };
    expect(m.name).toBe("Vegas");
    for (const i of m.icons) expect(existsSync(`${PUBLIC}/icons/${i.src}`), i.src).toBe(true);
  });

  it("fonts and emoji ship with their licences, and the licences are recorded", () => {
    expect(readFileSync(`${PUBLIC}/fonts/OFL.txt`, "utf8")).toContain("SIL OPEN FONT LICENSE");
    expect(readFileSync(`${PUBLIC}/emoji/LICENSE`, "utf8")).toContain("MIT License");
    const record = readFileSync("docs/asset-licenses.md", "utf8");
    for (const f of [...readdirSync(`${PUBLIC}/fonts`), ...readdirSync(`${PUBLIC}/emoji`)].filter((f) => /\.(woff2|svg)$/.test(f))) {
      expect(record, `${f} is not listed in docs/asset-licenses.md`).toContain(f);
    }
  });

  it("emoji SVGs contain no scripts or external references", () => {
    for (const f of readdirSync(`${PUBLIC}/emoji`).filter((f) => f.endsWith(".svg"))) {
      const svg = readFileSync(`${PUBLIC}/emoji/${f}`, "utf8");
      expect(svg, f).not.toMatch(/<script|on[a-z]+=|href="(?!#)/i);
    }
  });
});
