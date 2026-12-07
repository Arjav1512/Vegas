/**
 * Where the game server is (decision D5). In production the web app (Vercel) and the game server (Render) are on
 * different origins: VITE_SERVER_URL, set at build time, is the server's https URL and the WebSocket URL derives
 * from it. Without it (local development, the end-to-end tests, Vercel previews) everything is same-origin: the Vite
 * dev and preview servers proxy /api and /ws to the local game server.
 */

/** The server base without a trailing slash, or "" for same-origin. */
export function serverBase(configured: string | undefined = import.meta.env.VITE_SERVER_URL as string | undefined): string {
  return (configured ?? "").trim().replace(/\/+$/, "");
}

export function apiUrl(path: string, base = serverBase()): string {
  return `${base}${path}`;
}

/** The WebSocket URL: wss for an https server (and for an https page when same-origin). */
export function wsUrl(base = serverBase(), page?: { protocol: string; host: string }): string {
  if (base) return `${base.replace(/^http/, "ws")}/ws`;
  const { protocol, host } = page ?? location;
  return `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`;
}

/**
 * Checks VITE_SERVER_URL when building (vite.config.ts; docs/deployment.md): an https origin (http only for a local
 * server), required for Vercel's production deployment. Preview deployments build without it and so never reach the
 * production server (decision D15). Returns the origin, or null for a same-origin build.
 */
export function gameServerUrl(raw: string | undefined, vercelEnv: string | undefined): string | null {
  const value = raw?.trim().replace(/\/+$/, "") ?? "";
  if (!value) {
    if (vercelEnv === "production") throw new Error("VITE_SERVER_URL must be set for the production deployment (the Render server's https URL).");
    return null;
  }
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error("VITE_SERVER_URL is not a URL.");
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error("VITE_SERVER_URL must use https.");
  if (u.origin !== value) throw new Error("VITE_SERVER_URL must be an origin only (scheme and host, no path).");
  return u.origin;
}

/** Checks VITE_SUPABASE_URL when building: the project's https origin (http only for a local Supabase), or null. */
export function supabaseOrigin(raw: string | undefined): string | null {
  const value = raw?.trim().replace(/\/+$/, "") ?? "";
  if (!value) return null;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error("VITE_SUPABASE_URL is not a URL.");
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.origin !== value || !(u.protocol === "https:" || (local && u.protocol === "http:"))) throw new Error("VITE_SUPABASE_URL must be the project's https URL (no path).");
  return u.origin;
}
