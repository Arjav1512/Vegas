// Test support for accounts: a fake Supabase project with its own signing key, served as a JWKS over HTTP, so the
// verifier runs exactly as in production (createRemoteJWKSet), and helpers to mint access tokens. With `users`, it
// also answers the few Auth endpoints supabase-js uses for password sign-in (token, user, logout), for the browser
// tests. Never used outside tests.
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";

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

/** `users`: email → password, for the Auth endpoints. `port`: a fixed port (browser tests). */
export async function fakeSupabase(opts: { users?: Record<string, string>; port?: number } = {}): Promise<FakeSupabase> {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const other = await generateKeyPair("ES256");
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "ES256", use: "sig" };
  const refresh = new Map<string, string>(); // refresh token → email
  const json = (res: ServerResponse, status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(JSON.stringify(data));
  };
  const session = async (email: string) => {
    const id = accountIdFor(email);
    const access = await mint(id, { email });
    const rt = randomUUID();
    refresh.set(rt, email);
    const user = { id, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
    return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: rt, user };
  };
  const server: Server = createServer((req, res) => {
    void (async () => {
      const path = new URL(req.url ?? "/", "http://x");
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version" });
        return res.end();
      }
      if (path.pathname === "/auth/v1/.well-known/jwks.json") return json(res, 200, { keys: [jwk] });
      if (path.pathname === "/auth/v1/token" && req.method === "POST" && opts.users) {
        const b = await body(req);
        if (path.searchParams.get("grant_type") === "password") {
          const email = String(b.email ?? "").toLowerCase();
          if (opts.users[email] === undefined || opts.users[email] !== b.password) return json(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
          return json(res, 200, await session(email));
        }
        const email = refresh.get(String(b.refresh_token ?? ""));
        return email ? json(res, 200, await session(email)) : json(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      }
      if (path.pathname === "/auth/v1/logout") {
        res.writeHead(204, { "access-control-allow-origin": "*" });
        return res.end();
      }
      res.writeHead(404, { "access-control-allow-origin": "*" });
      res.end();
    })();
  });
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
