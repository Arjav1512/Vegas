// Test support for accounts: a fake Supabase project with its own signing key, served as a JWKS over HTTP, so the
// verifier runs exactly as in production (createRemoteJWKSet), and helpers to mint access tokens. With `users`, it
// also answers the few Auth endpoints supabase-js uses for password sign-in and password change (token, user,
// logout), for the browser tests. Never used outside tests.
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, jwtVerify, SignJWT, type JWK } from "jose";

export interface FakeSupabase {
  readonly url: string;
  /** An access token as Supabase issues it; `claims` and `opts` override parts to make it invalid. */
  token(sub?: string, claims?: Record<string, unknown>, opts?: { expiresIn?: string; issuer?: string; audience?: string; key?: "other" }): Promise<string>;
  close(): Promise<void>;
}

/** A stable account id per email, so a user is the same account across sign-ins. */
export function accountIdFor(email: string): string {
  const h = createHash("sha256").update(email.toLowerCase()).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c: Buffer) => (data += c.toString("utf8")));
    req.on("end", () => {
      try {
        resolve(JSON.parse(data || "{}") as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
  });
}

/**
 * `users`: email → password, for the Auth endpoints. `anyUser`: any email at this domain signs in with this password
 * the first time (each browser test gets accounts of its own, so tests running in parallel never share a ledger).
 * `port`: a fixed port (browser tests).
 */
export async function fakeSupabase(opts: { users?: Record<string, string>; anyUser?: { domain: string; password: string }; port?: number } = {}): Promise<FakeSupabase> {
  const users = new Map(Object.entries(opts.users ?? {}));
  const passwordOf = (email: string) => users.get(email) ?? (opts.anyUser && email.endsWith(`@${opts.anyUser.domain}`) ? opts.anyUser.password : undefined);
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const other = await generateKeyPair("ES256");
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "ES256", use: "sig" };
  const refresh = new Map<string, { email: string; sid: string }>(); // refresh token → account and session
  const json = (res: ServerResponse, status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(JSON.stringify(data));
  };
  /** A session; a refresh keeps its session id, as Supabase does, so "sign out other devices" can tell them apart. */
  const session = async (email: string, sid: string = randomUUID()) => {
    const id = accountIdFor(email);
    const access = await mint(id, { email, session_id: sid });
    const rt = randomUUID();
    refresh.set(rt, { email, sid });
    const user = { id, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
    return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: rt, user };
  };
  const server: Server = createServer((req, res) => {
    void (async () => {
      const path = new URL(req.url ?? "/", "http://x");
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version" });
        return res.end();
      }
      if (path.pathname === "/auth/v1/.well-known/jwks.json") return json(res, 200, { keys: [jwk] });
      const auth = opts.users !== undefined || opts.anyUser !== undefined;
      if (path.pathname === "/auth/v1/token" && req.method === "POST" && auth) {
        const b = await body(req);
        if (path.searchParams.get("grant_type") === "password") {
          const email = String(b.email ?? "").toLowerCase();
          const password = passwordOf(email);
          if (password === undefined || password !== b.password) return json(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
          return json(res, 200, await session(email));
        }
        const rt = String(b.refresh_token ?? "");
        const known = refresh.get(rt);
        if (!known) return json(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        refresh.delete(rt); // refresh tokens are single use
        return json(res, 200, await session(known.email, known.sid));
      }
      // Password change (updateUser): Supabase refuses the same password and, by default, anything under 6 characters.
      if (path.pathname === "/auth/v1/user" && req.method === "PUT" && auth) {
        const email = await emailOf(req.headers.authorization);
        if (!email) return json(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
        const b = await body(req);
        const next = String(b.password ?? "");
        if (next === passwordOf(email)) return json(res, 422, { code: 422, error_code: "same_password", msg: "New password should be different from the old password." });
        if (next.length < 6) return json(res, 422, { code: 422, error_code: "weak_password", msg: "Password should be at least 6 characters.", weak_password: { reasons: ["length"] } });
        users.set(email, next);
        return json(res, 200, (await session(email)).user);
      }
      // Sign-out revokes refresh tokens like Supabase (QA-16): scope "local" this session, "others" every other session
      // of the account, "global" all of them. Access tokens stay valid until they expire, as with Supabase.
      if (path.pathname === "/auth/v1/logout") {
        const claims = await claimsOf(req.headers.authorization);
        const scope = path.searchParams.get("scope") ?? "global";
        if (claims) {
          for (const [rt, s] of refresh) {
            if (s.email !== claims.email) continue;
            const mine = s.sid === claims.sid;
            if (scope === "global" || (scope === "local" && mine) || (scope === "others" && !mine)) refresh.delete(rt);
          }
        }
        res.writeHead(204, { "access-control-allow-origin": "*" });
        return res.end();
      }
      res.writeHead(404, { "access-control-allow-origin": "*" });
      res.end();
    })();
  });
  const claimsOf = async (authorization: string | undefined): Promise<{ email: string; sid: string } | null> => {
    try {
      const { payload } = await jwtVerify((authorization ?? "").replace(/^Bearer /, ""), publicKey);
      return typeof payload.email === "string" && typeof payload.session_id === "string" ? { email: payload.email, sid: payload.session_id } : null;
    } catch {
      return null;
    }
  };
  const emailOf = async (authorization: string | undefined): Promise<string | null> => {
    try {
      const { payload } = await jwtVerify((authorization ?? "").replace(/^Bearer /, ""), publicKey);
      return typeof payload.email === "string" ? payload.email : null;
    } catch {
      return null;
    }
  };
  await new Promise<void>((r) => server.listen(opts.port ?? 0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const mint = (sub: string = randomUUID(), claims: Record<string, unknown> = {}, o: { expiresIn?: string; issuer?: string; audience?: string; key?: "other" } = {}) =>
      new SignJWT({ role: "authenticated", aal: "aal1", session_id: randomUUID(), is_anonymous: false, email: "player@example.com", ...claims })
        .setProtectedHeader({ alg: "ES256", kid: "test-key", typ: "JWT" })
        .setSubject(sub)
        .setIssuer(o.issuer ?? `${url}/auth/v1`)
        .setAudience(o.audience ?? "authenticated")
        .setIssuedAt()
        .setExpirationTime(o.expiresIn ?? "1h")
        .sign(o.key === "other" ? other.privateKey : privateKey);
  return {
    url,
    token: mint,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
