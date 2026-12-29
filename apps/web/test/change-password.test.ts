// Change password supports Supabase's "Secure password change" (a code by email when the session isn't recent) and
// "Require current password" (the current password is sent and enforced server-side); the reset flow must still set a
// password WITHOUT a current one (owner, 2026-12-29). These check the calls the app makes to supabase-js.
import type * as AuthNS from "../src/account/auth";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(async () => ({ data: { session: { user: { email: "player@example.com", user_metadata: {} } } } })),
    signInWithPassword: vi.fn(async (_a: Record<string, unknown>) => ({ error: null as unknown })),
    updateUser: vi.fn(async (_a: Record<string, unknown>) => ({ error: null as unknown })),
    reauthenticate: vi.fn(async () => ({ error: null as unknown })),
    signOut: vi.fn(async (_a: Record<string, unknown>) => ({ error: null })),
    onAuthStateChange: vi.fn(),
  },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth }) }));

let mod: typeof AuthNS;
beforeAll(async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "pk_test_key");
  mod = await import("../src/account/auth");
});
beforeEach(() => {
  auth.signInWithPassword.mockClear().mockResolvedValue({ error: null });
  auth.updateUser.mockClear().mockResolvedValue({ error: null });
  auth.reauthenticate.mockClear().mockResolvedValue({ error: null });
  auth.signOut.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("change password with Supabase's secure-change and require-current-password settings", () => {
  it("proves the current password and sends it to the update (so 'Require current password' is honoured)", async () => {
    const r = await mod.changePassword("old-password", "a-new-password-2026", "captcha");
    expect(r).toEqual({ ok: true });
    expect(auth.signInWithPassword).toHaveBeenCalledWith(expect.objectContaining({ email: "player@example.com", password: "old-password" }));
    expect(auth.updateUser).toHaveBeenCalledWith(expect.objectContaining({ password: "a-new-password-2026", current_password: "old-password" }));
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("when the update needs reauthentication, emails a code and asks for it, then finishes with the code", async () => {
    // First attempt: GoTrue says the session must reauthenticate.
    auth.updateUser.mockResolvedValueOnce({ error: { code: "reauthentication_needed", message: "Password update requires reauthentication." } });
    const first = await mod.changePassword("old-password", "a-new-password-2026", "captcha");
    expect(first).toEqual({ ok: false, error: "reauth" });
    expect(auth.reauthenticate).toHaveBeenCalledTimes(1);

    // Second attempt carries the emailed code as the nonce, and does not re-run the password sign-in.
    auth.signInWithPassword.mockClear();
    const second = await mod.changePassword("old-password", "a-new-password-2026", "captcha", "123456");
    expect(second).toEqual({ ok: true });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.updateUser).toHaveBeenLastCalledWith(expect.objectContaining({ password: "a-new-password-2026", current_password: "old-password", nonce: "123456" }));
  });

  it("a wrong current password is reported without touching the update", async () => {
    auth.signInWithPassword.mockResolvedValueOnce({ error: { status: 400, code: "invalid_credentials" } });
    const r = await mod.changePassword("wrong", "a-new-password-2026", "captcha");
    expect(r).toEqual({ ok: false, error: "current" });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("the reset flow sets a password WITHOUT a current one, so Forgot password keeps working", async () => {
    const r = await mod.setPassword("a-new-password-2026", true);
    expect(r).toEqual({ ok: true });
    const arg = auth.updateUser.mock.calls.at(-1)![0];
    expect(arg.password).toBe("a-new-password-2026");
    expect(arg).not.toHaveProperty("current_password");
    expect(arg).not.toHaveProperty("nonce");
  });
});
