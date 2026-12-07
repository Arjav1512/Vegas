// Access token verification (auth.ts, TD-023): only a token signed by the project's published key, for the right
// issuer and audience, unexpired, for a real (non-anonymous) authenticated user, gives an account id.
import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bearer, supabaseVerifier, type Verifier } from "../src/auth";
import { fakeSupabase, type FakeSupabase } from "./auth-support";

let supa: FakeSupabase;
let verifier: Verifier;
beforeAll(async () => {
  supa = await fakeSupabase();
  verifier = supabaseVerifier(supa.url);
});
afterAll(() => supa.close());

describe("access tokens", () => {
  it("a valid token gives the account id (its subject)", async () => {
    const id = randomUUID();
    expect(await verifier.verify(await supa.token(id))).toBe(id);
  });

  it("refuses expired, wrong-audience, wrong-issuer and foreign-key tokens", async () => {
    expect(await verifier.verify(await supa.token(undefined, {}, { expiresIn: "-1m" }))).toBeNull();
    expect(await verifier.verify(await supa.token(undefined, {}, { audience: "anon" }))).toBeNull();
    expect(await verifier.verify(await supa.token(undefined, {}, { issuer: "https://evil.supabase.co/auth/v1" }))).toBeNull();
    expect(await verifier.verify(await supa.token(undefined, {}, { key: "other" }))).toBeNull();
  });

  it("refuses anonymous users, other roles and non-UUID subjects", async () => {
    expect(await verifier.verify(await supa.token(undefined, { is_anonymous: true }))).toBeNull();
    expect(await verifier.verify(await supa.token(undefined, { role: "service_role" }))).toBeNull();
    expect(await verifier.verify(await supa.token("not-a-uuid"))).toBeNull();
  });

  it("refuses the shared-secret algorithm (HS256) and unsigned tokens, and garbage", async () => {
    const hs = await new SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(randomUUID())
      .setIssuer(`${supa.url}/auth/v1`)
      .setAudience("authenticated")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("legacy-shared-secret-at-least-32-bytes!!"));
    expect(await verifier.verify(hs)).toBeNull();
    const [h, p] = (await supa.token()).split(".");
    const none = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${p}.`;
    expect(h).toBeTruthy();
    expect(await verifier.verify(none)).toBeNull();
    expect(await verifier.verify("not.a.token")).toBeNull();
    expect(await verifier.verify("")).toBeNull();
    expect(await verifier.verify("x".repeat(5000))).toBeNull();
  });

  it("reads only a well-formed Bearer header", () => {
    expect(bearer("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearer("bearer abc")).toBeNull();
    expect(bearer("Basic abc")).toBeNull();
    expect(bearer(undefined)).toBeNull();
    expect(bearer("Bearer abc def")).toBeNull();
  });
});
