// Test support for accounts: a fake Supabase project with its own signing key, served as a JWKS over HTTP, so the
// verifier runs exactly as in production (createRemoteJWKSet), and helpers to mint access tokens.
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";

export interface FakeSupabase {
  readonly url: string;
  /** An access token as Supabase issues it; `claims` and `opts` override parts to make it invalid. */
  token(sub?: string, claims?: Record<string, unknown>, opts?: { expiresIn?: string; issuer?: string; audience?: string; key?: "other" }): Promise<string>;
  close(): Promise<void>;
}

export async function fakeSupabase(): Promise<FakeSupabase> {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const other = await generateKeyPair("ES256");
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "ES256", use: "sig" };
  const server: Server = createServer((req, res) => {
    if (req.url === "/auth/v1/.well-known/jwks.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ keys: [jwk] }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    token: (sub = randomUUID(), claims = {}, opts = {}) =>
      new SignJWT({ role: "authenticated", aal: "aal1", session_id: randomUUID(), is_anonymous: false, email: "player@example.com", ...claims })
        .setProtectedHeader({ alg: "ES256", kid: "test-key", typ: "JWT" })
        .setSubject(sub)
        .setIssuer(opts.issuer ?? `${url}/auth/v1`)
        .setAudience(opts.audience ?? "authenticated")
        .setIssuedAt()
        .setExpirationTime(opts.expiresIn ?? "1h")
        .sign(opts.key === "other" ? other.privateKey : privateKey),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
