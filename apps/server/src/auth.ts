/**
 * Supabase Auth access tokens, verified locally (ADR 0005, TD-023; docs/persistence-audit.md §2.3). The web app signs
 * in with supabase-js and sends its short-lived access token (a JWT) to the game server: in the WebSocket HELLO or a
 * LINK_ACCOUNT intent, or as `Authorization: Bearer` on the HTTP API. Never in a URL. The token is never logged.
 *
 * Checked: signature against the project's published signing keys (JWKS, asymmetric only, cached by jose),
 * issuer, audience `authenticated`, expiry, role `authenticated`, not an anonymous user, and a UUID subject. The
 * account id is the subject.
 *
 * Known limit: a token stays valid until it expires (about an hour) even after sign-out; the server does not ask
 * Supabase on every check. Accounts only add identity here; seats still need an invite or an existing seat (INV-7).
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface Verifier {
  /** The account id for a valid token, or null. Never throws, never logs the token. */
  verify(token: string): Promise<string | null>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Supabase's asymmetric signing algorithms. HS256 (the legacy shared secret) is never accepted. */
const ALGORITHMS = ["ES256", "RS256", "EdDSA"];
const MAX_TOKEN_CHARS = 4096;

/** `keys` defaults to the project's JWKS endpoint; tests pass a local key set. */
export function supabaseVerifier(supabaseUrl: string, keys?: JWTVerifyGetKey): Verifier {
  const base = supabaseUrl.replace(/\/+$/, "");
  const issuer = `${base}/auth/v1`;
  const jwks = keys ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), { cooldownDuration: 30_000, cacheMaxAge: 10 * 60_000 });
  return {
    async verify(token) {
      if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_CHARS) return null;
      try {
        const { payload } = await jwtVerify(token, jwks, { issuer, audience: "authenticated", algorithms: ALGORITHMS, clockTolerance: 5 });
        if (payload.role !== "authenticated" || payload.is_anonymous === true) return null;
        return typeof payload.sub === "string" && UUID.test(payload.sub) ? payload.sub.toLowerCase() : null;
      } catch {
        return null;
      }
    },
  };
}

/** The token from an `Authorization: Bearer …` header, or null. */
export function bearer(header: string | string[] | undefined): string | null {
  const v = Array.isArray(header) ? header[0] : header;
  const m = v ? /^Bearer ([A-Za-z0-9._~+/=-]+)$/.exec(v.trim()) : null;
  return m ? m[1]! : null;
}
