/**
 * The game server's configuration, read once from the environment and checked before anything starts
 * (docs/deployment.md lists every variable). Error messages name the variable, never its value: several are secrets.
 *
 * Production (NODE_ENV=production) is strict: it needs a database and the event key (tables must survive restarts),
 * an explicit list of allowed web origins, and it refuses the end-to-end test overrides.
 */
import { parseEventKey } from "./persist/crypto";

export interface Config {
  readonly production: boolean;
  readonly port: number;
  readonly host: string;
  /** Only for the startup banner in development (the Vite dev server's port). */
  readonly webPort: number;
  readonly databaseUrl: string | null;
  readonly eventKey: Buffer | null;
  /** Web origins allowed to call the API and open the WebSocket. Null: not checked (development only). */
  readonly allowedOrigins: readonly string[] | null;
  /** 1 or more: a public edge is in front, so its client-address headers are trusted (Render: 1). 0 = use the socket. */
  readonly trustProxy: number;
  /** A header the proxy in front sets to the client's address (Render's Cloudflare edge: cf-connecting-ip). Missing: true-client-ip. */
  readonly clientIpHeader: string | null;
  /**
   * The Supabase project URL (public). When set, accounts are on: access tokens are verified against the project's
   * signing keys, and only signed-in accounts can create tables (RQ-83). Unset (local development): guests host.
   */
  readonly supabaseUrl: string | null;
  /** The day of the month Render's billing period starts (UTC), for the bandwidth guard; null = unset (the 1st). */
  readonly bandwidthPeriodStartDay: number | null;
  /** The most tables open at once on this server (P5; 20 since the owner's D5, 2026-12-15). */
  readonly maxOpenTables: number;
  /** Verifiable shuffle (docs/verifiable-shuffle.md): FAIRNESS=on. Off by default; on in production since 2026-12-15. */
  readonly fairness: boolean;
  /** End-to-end test server only: per-IP limit per minute for creating tables and following invites. */
  readonly e2eRateLimit: number | null;
  /** End-to-end test server only: seconds between hands. */
  readonly e2eBetweenHandsSec: number | null;
  readonly e2eNoWsDeflate: boolean;
}

export type ConfigResult = { readonly ok: true; readonly config: Config } | { readonly ok: false; readonly errors: readonly string[] };

export function loadConfig(env: Readonly<Record<string, string | undefined>>): ConfigResult {
  const errors: string[] = [];
  const value = (name: string) => {
    const v = env[name]?.trim();
    return v ? v : undefined;
  };
  const production = value("NODE_ENV") === "production";

  const int = (name: string, fallback: number, min: number, max: number): number => {
    const v = value(name);
    if (v === undefined) return fallback;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) {
      errors.push(`${name} must be a whole number from ${min} to ${max}.`);
      return fallback;
    }
    return n;
  };

  const port = int("PORT", 8787, 1, 65535);
  const webPort = int("WEB_PORT", 5173, 1, 65535);
  const host = value("HOST") ?? "0.0.0.0";
  const trustProxy = int("TRUST_PROXY", 0, 0, 5);
  const clientIpHeader = value("CLIENT_IP_HEADER")?.toLowerCase() ?? null;
  if (clientIpHeader !== null && !/^[a-z0-9-]{1,40}$/.test(clientIpHeader)) errors.push("CLIENT_IP_HEADER must be a header name, for example cf-connecting-ip");

  let databaseUrl: string | null = null;
  let eventKey: Buffer | null = null;
  const db = value("DATABASE_URL");
  if (db !== undefined) {
    let protocol = "";
    try {
      protocol = new URL(db).protocol;
    } catch {
      /* reported below */
    }
    if (protocol !== "postgres:" && protocol !== "postgresql:") errors.push("DATABASE_URL must be a postgres:// or postgresql:// connection string.");
    else databaseUrl = db;
    try {
      eventKey = parseEventKey(env.EVENT_KEY);
    } catch {
      errors.push("EVENT_KEY must be set with DATABASE_URL: 32 random bytes, base64-encoded (openssl rand -base64 32).");
    }
  } else if (production) {
    errors.push("DATABASE_URL is required in production: without it every table is lost on restart.");
  }

  let allowedOrigins: string[] | null = null;
  const origins = value("ALLOWED_ORIGINS");
  if (origins !== undefined) {
    allowedOrigins = [];
    for (const raw of origins.split(",").map((o) => o.trim()).filter(Boolean)) {
      let origin = "";
      try {
        origin = new URL(raw).origin;
      } catch {
        /* reported below */
      }
      if (!origin || origin === "null" || origin !== raw) {
        errors.push(`ALLOWED_ORIGINS: "${raw}" is not an origin (scheme and host only, for example https://vegas.vercel.app, no path or trailing slash).`);
      } else if (production && !origin.startsWith("https://")) {
        errors.push(`ALLOWED_ORIGINS: "${raw}" must use https in production.`);
      } else allowedOrigins.push(origin);
    }
    if (allowedOrigins.length === 0 && !errors.some((e) => e.startsWith("ALLOWED_ORIGINS"))) errors.push("ALLOWED_ORIGINS is empty.");
  } else if (production) {
    errors.push("ALLOWED_ORIGINS is required in production: the web app's origin, for example https://vegas.vercel.app.");
  }

  let supabaseUrl: string | null = null;
  const supa = value("SUPABASE_URL");
  if (supa !== undefined) {
    let u: URL | null = null;
    try {
      u = new URL(supa);
    } catch {
      /* reported below */
    }
    const local = u?.hostname === "localhost" || u?.hostname === "127.0.0.1";
    if (!u || u.origin !== supa.replace(/\/+$/, "") || !(u.protocol === "https:" || (local && !production && u.protocol === "http:"))) {
      errors.push("SUPABASE_URL must be the project's https URL, for example https://abcdefgh.supabase.co (no path).");
    } else supabaseUrl = u.origin;
  } else if (production) {
    errors.push("SUPABASE_URL is required in production: accounts sign in with Supabase Auth, and only accounts can create tables.");
  }

  // P5: the bandwidth guard counts per Render billing period (owner, 2026-12-13: it starts on the 1st). Days past
  // the 28th would skip February, so they're refused.
  const bandwidthPeriodStartDay = value("BANDWIDTH_PERIOD_START_DAY") === undefined ? null : int("BANDWIDTH_PERIOD_START_DAY", 1, 1, 28);
  const maxOpenTables = int("MAX_OPEN_TABLES", 20, 1, 500);
  const fairnessValue = value("FAIRNESS")?.toLowerCase();
  if (fairnessValue !== undefined && fairnessValue !== "on" && fairnessValue !== "off") errors.push("FAIRNESS must be on or off.");
  const fairness = fairnessValue === "on";

  const e2e = (name: string, max: number): number | null => {
    if (value(name) === undefined) return null;
    if (production) {
      errors.push(`${name} is a test-only setting and is refused in production.`);
      return null;
    }
    const n = int(name, 0, 1, max);
    return n > 0 ? n : null;
  };
  const e2eRateLimit = e2e("VEGAS_E2E_RATE_LIMIT", 10_000);
  const e2eBetweenHandsSec = e2e("VEGAS_E2E_BETWEEN_HANDS_SEC", 60);
  // Test-only: no WebSocket compression, as behind Render's edge, so the browser tests exercise D7's own compression.
  const e2eNoWsDeflate = e2e("VEGAS_E2E_NO_WS_DEFLATE", 1) === 1;

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, config: { production, port, host, webPort, databaseUrl, eventKey, allowedOrigins, trustProxy, clientIpHeader, supabaseUrl, bandwidthPeriodStartDay, maxOpenTables, fairness, e2eRateLimit, e2eBetweenHandsSec, e2eNoWsDeflate } };
}
