/**
 * The Counter design system's tokens are the only source of colours and sizes in the web app
 * (docs/design-system/README.md). Proves the generated token files are current, the generator maps
 * every theme, and the raw-colour lint check fires.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain ES module tooling script without type declarations.
import { buildCss, buildTs, CSS_OUT, kebab, readTokens, TS_OUT } from "../scripts/design-tokens.mjs";
// @ts-expect-error: plain ES module tooling script without type declarations.
import { checkTree, findRawColours, LEGACY_FILES } from "../scripts/check-colours.mjs";

type Hit = { line: number; text: string; kind: string };
const find = findRawColours as (text: string, opts?: { css?: boolean }) => Hit[];

describe("generated token files", () => {
  const tokens = readTokens();

  it("are up to date with docs/design-system/tokens.json", () => {
    expect(readFileSync(CSS_OUT, "utf8")).toBe(buildCss(tokens));
    expect(readFileSync(TS_OUT, "utf8")).toBe(buildTs(tokens));
  });

  it("give every theme its own data-theme block, with Jade as the default", () => {
    const css: string = buildCss(tokens);
    expect(Object.keys(tokens.theme)).toEqual(["jade", "oxblood", "ink", "carbon"]);
    expect(css).toContain(':root,\n[data-theme="jade"]');
    for (const t of ["oxblood", "ink", "carbon"]) {
      const block = css.slice(css.indexOf(`[data-theme="${t}"] {`));
      expect(block).toContain(`--accent: ${tokens.theme[t].accent};`);
      expect(block).toContain(`--felt-gradient: ${tokens.theme[t].feltGradient};`);
    }
  });

  it("define every variable the shadow tokens reference", () => {
    const css: string = buildCss(tokens);
    for (const shadow of Object.values(tokens.shadow) as string[]) {
      for (const [, name] of shadow.matchAll(/var\((--[a-z0-9-]+)\)/g)) expect(css).toContain(`${name}:`);
    }
  });

  it("names variables in kebab-case", () => {
    expect(kebab("surface2Hover")).toBe("surface2-hover");
    expect(kebab("suitDiamond4")).toBe("suit-diamond4");
    expect(kebab("accentTint18", true)).toBe("accent-tint-18");
    expect(kebab("rail-collapsed")).toBe("rail-collapsed");
  });
});

describe("raw colour check", () => {
  it("finds hex, functional and named colours", () => {
    expect(find(`const c = "#5ee3a1";`).map((h) => h.kind)).toEqual(["hex colour"]);
    expect(find(`.x { color: rgba(0,0,0,.5); }`, { css: true }).map((h) => h.kind)).toEqual(["colour function"]);
    expect(find(`.x { background: white; }`, { css: true }).map((h) => h.kind)).toEqual(["named colour"]);
    expect(find(`.x { border: 1px solid red; }`, { css: true }).map((h) => h.kind)).toEqual(["named colour"]);
    expect(find(`const s = { color: "hsl(10 20% 30%)" };`)).toHaveLength(1);
  });

  it("allows tokens, keywords, selectors and ids", () => {
    expect(find(`.white-card { color: var(--color-text1); background: transparent; fill: currentColor; }`, { css: true })).toEqual([]);
    expect(find(`document.getElementById("root"); const href = "#ledger";`)).toEqual([]);
    expect(find(`/* was #fff */ .x { color: var(--accent); }`, { css: true })).toEqual([]);
    expect(find(`/* Spec: rgba(0,0,0,.6)\n   and #fff */\n.x { color: var(--accent); }`, { css: true })).toEqual([]);
    expect(find(`/* note */\n.x { color: #fff; }`, { css: true })).toEqual([{ line: 2, text: "#fff", kind: "hex colour" }]);
  });

  it("passes on the web source today (legacy files are listed, and must be emptied before merge)", () => {
    expect(checkTree()).toEqual([]);
    expect(Array.isArray(LEGACY_FILES)).toBe(true);
  });
});
