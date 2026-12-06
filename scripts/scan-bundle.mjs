// Fails when the built web app contains something secret (docs/persistence-audit.md §2.4, P2). Everything in the
// bundle is public: Vite inlines every VITE_ variable, so a secret given a VITE_ name, or imported by mistake, would
// ship to every visitor. Run after `vite build` by Vercel's build command (vercel.json) and by CI; proven by
// tests/scan-bundle.test.ts.
//
// Usage: node scripts/scan-bundle.mjs [dir]   (default apps/web/dist)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** What must never appear in a public bundle. Names only: values are never printed. */
export const RULES = [
  { name: "Postgres connection string", re: /postgres(?:ql)?:\/\/[^\s"'`]+@/i },
  { name: "Supabase service role", re: /service_role/ },
  { name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: "server-only variable name", re: /\b(?:DATABASE_URL|EVENT_KEY|BACKUP_DATABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_JWT_SECRET)\b/ },
  { name: "age secret key", re: /AGE-SECRET-KEY-/ },
  { name: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  // A JSON Web Token (header.payload.signature). P3 adds the Supabase publishable key, which is a public JWT for the
  // anon role: it will be allowed by its exact value, never by pattern.
  { name: "JSON Web Token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
];

const TEXT = /\.(?:js|mjs|css|html|json|map|txt|webmanifest|svg)$/i;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (TEXT.test(name)) yield p;
  }
}

/** Every rule broken in `dir`, as { file, rule }. */
export function scan(dir) {
  const found = [];
  for (const file of files(dir)) {
    const text = readFileSync(file, "utf8");
    for (const rule of RULES) if (rule.re.test(text)) found.push({ file: relative(dir, file), rule: rule.name });
  }
  return found;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = join(ROOT, process.argv[2] ?? "apps/web/dist");
  try {
    statSync(dir);
  } catch {
    console.error(`scan-bundle: ${relative(ROOT, dir)} does not exist; build the web app first.`);
    process.exit(1);
  }
  const found = scan(dir);
  if (found.length > 0) {
    for (const f of found) console.error(`scan-bundle: ${f.file}: ${f.rule}`);
    console.error("scan-bundle: the web bundle contains secret material; not deploying it.");
    process.exit(1);
  }
  console.log(`scan-bundle: ${relative(ROOT, dir)} is clean.`);
}
