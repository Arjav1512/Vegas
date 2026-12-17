// The game server's settings (config.ts, docs/deployment.md): production is strict, development stays easy, and no
// error message ever repeats a secret.
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

const KEY = Buffer.alloc(32, 7).toString("base64");
const DB = "postgresql://vegas_server.abc:s3cret-password@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require";
const PROD = { NODE_ENV: "production", DATABASE_URL: DB, EVENT_KEY: KEY, ALLOWED_ORIGINS: "https://vegas.vercel.app", TRUST_PROXY: "1", PORT: "10000", SUPABASE_URL: "https://abcdefgh.supabase.co" };

const errorsOf = (env: Record<string, string | undefined>) => {
  const r = loadConfig(env);
  return r.ok ? [] : r.errors;
};

describe("config", () => {
  it("development defaults: in memory, origins not checked, socket address for limits", () => {
    const r = loadConfig({});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config).toMatchObject({ production: false, port: 8787, host: "0.0.0.0", databaseUrl: null, eventKey: null, allowedOrigins: null, trustProxy: 0, supabaseUrl: null, e2eRateLimit: null, e2eBetweenHandsSec: null });
  });

  it("at most 20 open tables unless MAX_OPEN_TABLES says otherwise (owner's D5)", () => {
    const cap = (env: Record<string, string>) => { const r = loadConfig({ ...PROD, ...env }); return r.ok ? r.config.maxOpenTables : r.errors; };
    expect(cap({})).toBe(20);
    expect(cap({ MAX_OPEN_TABLES: "35" })).toBe(35);
  });

  it("a complete production setup is accepted", () => {
    const r = loadConfig(PROD);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config).toMatchObject({ production: true, port: 10000, databaseUrl: DB, allowedOrigins: ["https://vegas.vercel.app"], trustProxy: 1 });
    expect(r.config.eventKey!.length).toBe(32);
  });

  it("production refuses to start without a database, the event key or allowed origins", () => {
    expect(errorsOf({ NODE_ENV: "production" })).toEqual([
      expect.stringContaining("DATABASE_URL is required in production"),
      expect.stringContaining("ALLOWED_ORIGINS is required in production"),
      expect.stringContaining("SUPABASE_URL is required in production"),
    ]);
    expect(errorsOf({ ...PROD, EVENT_KEY: undefined })).toEqual([expect.stringContaining("EVENT_KEY must be set")]);
    expect(errorsOf({ ...PROD, EVENT_KEY: "too-short" })).toEqual([expect.stringContaining("EVENT_KEY must be set")]);
  });

  it("production refuses the end-to-end test overrides", () => {
    expect(errorsOf({ ...PROD, VEGAS_E2E_RATE_LIMIT: "500", VEGAS_E2E_BETWEEN_HANDS_SEC: "9" })).toEqual([
      expect.stringContaining("VEGAS_E2E_RATE_LIMIT is a test-only setting"),
      expect.stringContaining("VEGAS_E2E_BETWEEN_HANDS_SEC is a test-only setting"),
    ]);
    const dev = loadConfig({ VEGAS_E2E_RATE_LIMIT: "500", VEGAS_E2E_BETWEEN_HANDS_SEC: "9" });
    expect(dev.ok && dev.config).toMatchObject({ e2eRateLimit: 500, e2eBetweenHandsSec: 9 });
  });

  it("allowed origins: exact origins only, https in production", () => {
    expect(errorsOf({ ...PROD, ALLOWED_ORIGINS: "https://vegas.vercel.app/" })).toEqual([expect.stringContaining("is not an origin")]);
    expect(errorsOf({ ...PROD, ALLOWED_ORIGINS: "https://vegas.vercel.app/join" })).toEqual([expect.stringContaining("is not an origin")]);
    expect(errorsOf({ ...PROD, ALLOWED_ORIGINS: "*" })).toEqual([expect.stringContaining("is not an origin")]);
    expect(errorsOf({ ...PROD, ALLOWED_ORIGINS: "http://vegas.vercel.app" })).toEqual([expect.stringContaining("must use https in production")]);
    expect(errorsOf({ ...PROD, ALLOWED_ORIGINS: " , " })).toEqual([expect.stringContaining("ALLOWED_ORIGINS")]);
    const two = loadConfig({ ...PROD, ALLOWED_ORIGINS: "https://vegas.vercel.app, https://vegas.example.com" });
    expect(two.ok && two.config.allowedOrigins).toEqual(["https://vegas.vercel.app", "https://vegas.example.com"]);
    const dev = loadConfig({ ALLOWED_ORIGINS: "http://localhost:4173" });
    expect(dev.ok && dev.config.allowedOrigins).toEqual(["http://localhost:4173"]);
  });

  it("the Supabase URL: the project's https origin; accounts are off without it in development", () => {
    const ok = loadConfig({ ...PROD, SUPABASE_URL: "https://abcdefgh.supabase.co/" });
    expect(ok.ok && ok.config.supabaseUrl).toBe("https://abcdefgh.supabase.co");
    expect(errorsOf({ ...PROD, SUPABASE_URL: "http://abcdefgh.supabase.co" })).toEqual([expect.stringContaining("SUPABASE_URL must be")]);
    expect(errorsOf({ ...PROD, SUPABASE_URL: "https://abcdefgh.supabase.co/auth/v1" })).toEqual([expect.stringContaining("SUPABASE_URL must be")]);
    expect(errorsOf({ ...PROD, SUPABASE_URL: "http://127.0.0.1:54321" })).toEqual([expect.stringContaining("SUPABASE_URL must be")]);
    const local = loadConfig({ SUPABASE_URL: "http://127.0.0.1:54321" });
    expect(local.ok && local.config.supabaseUrl).toBe("http://127.0.0.1:54321");
  });

  it("numbers and connection strings are checked", () => {
    expect(errorsOf({ PORT: "eighty" })).toEqual([expect.stringContaining("PORT must be a whole number")]);
    expect(errorsOf({ PORT: "70000" })).toEqual([expect.stringContaining("PORT must be a whole number")]);
    expect(errorsOf({ TRUST_PROXY: "-1" })).toEqual([expect.stringContaining("TRUST_PROXY must be a whole number")]);
    expect(errorsOf({ DATABASE_URL: "mysql://u:p@h/db", EVENT_KEY: KEY })).toEqual([expect.stringContaining("DATABASE_URL must be a postgres://")]);
  });

  it("never repeats a secret in an error", () => {
    const leaky = "hunter2-leak-check";
    const errors = [
      ...errorsOf({ NODE_ENV: "production", DATABASE_URL: `mysql://u:${leaky}@h/db`, EVENT_KEY: leaky, ALLOWED_ORIGINS: "https://a.example" }),
      ...errorsOf({ DATABASE_URL: `postgres://u:${leaky}@h/db`, EVENT_KEY: `${leaky}==` }),
    ];
    expect(errors.length).toBeGreaterThan(0);
    for (const e of errors) expect(e).not.toContain(leaky);
  });
});
