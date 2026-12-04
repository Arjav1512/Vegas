// Fails when web source uses a raw colour value instead of a design token (docs/design-system/README.md
// "Use tokens only"). Run by `pnpm lint`; proven by tests/design-tokens.test.ts.
//
// Colours live only in the generated token files. Components use var(--color-*), var(--accent) and the
// other token variables; transparent, currentColor and inherit are allowed.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = "apps/web/src";

/** Generated from tokens.json: the only place raw colours may appear. */
export const TOKEN_FILES = ["apps/web/src/styles/tokens.css", "apps/web/src/styles/tokens.ts"];

/**
 * Pre-Counter files still being replaced on feat/counter-ui. Each is removed from this list when its
 * screen is rebuilt; the list must be empty before the branch merges.
 */
export const LEGACY_FILES = ["apps/web/src/styles.css", "apps/web/src/table/Effects.tsx", "apps/web/src/lib/chips.ts"];

const NAMED = [
  "white", "black", "red", "green", "blue", "yellow", "orange", "purple", "pink", "gray", "grey", "silver",
  "gold", "navy", "teal", "maroon", "olive", "lime", "aqua", "fuchsia", "brown", "cyan", "magenta", "beige",
  "ivory", "crimson", "indigo", "violet", "salmon", "coral", "tomato", "khaki", "lavender", "tan",
];

const PATTERNS = [
  { name: "hex colour", re: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g },
  { name: "colour function", re: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g },
];
const NAMED_IN_CSS = new RegExp(`(?<=[:\\s,(])(?:${NAMED.join("|")})(?=\\s*[;,)!\\s]|$)`, "gi");

/** Returns every raw colour in a file's text, with 1-based line numbers. */
export function findRawColours(text, { css = false } = {}) {
  const hits = [];
  // CSS comments (single- or multi-line) are documentation, not colours: blank them but keep line numbers.
  const source = css ? text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")) : text;
  const lines = source.split("\n");
  lines.forEach((line, i) => {
    const code = css ? line : line.replace(/\/\/.*$/, "");
    for (const { name, re } of PATTERNS) {
      for (const m of code.matchAll(re)) hits.push({ line: i + 1, text: m[0], kind: name });
    }
    if (css) {
      // Only inside declarations ("prop: value"), so selectors and class names never match.
      for (const decl of code.matchAll(/(?:^|[{;])\s*-{0,2}[a-z][a-z-]*\s*:\s*([^;{}]+)/g)) {
        for (const m of (" " + decl[1]).matchAll(NAMED_IN_CSS)) hits.push({ line: i + 1, text: m[0], kind: "named colour" });
      }
    }
  });
  return hits;
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function checkTree(root = ROOT) {
  const skip = new Set([...TOKEN_FILES, ...LEGACY_FILES]);
  const problems = [];
  for (const file of walk(join(root, SRC))) {
    const rel = relative(root, file).split("\\").join("/");
    if (skip.has(rel) || !/\.(css|ts|tsx)$/.test(rel)) continue;
    for (const hit of findRawColours(readFileSync(file, "utf8"), { css: rel.endsWith(".css") })) problems.push({ file: rel, ...hit });
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkTree();
  if (problems.length > 0) {
    for (const p of problems) console.error(`${p.file}:${p.line}  raw ${p.kind} "${p.text}": use a design token (var(--color-*), var(--accent), ...)`);
    console.error(`\n${problems.length} raw colour value(s). Colours come only from docs/design-system/tokens.json.`);
    process.exit(1);
  }
}
