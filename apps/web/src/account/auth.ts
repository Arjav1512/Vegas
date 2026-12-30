/**
 * Sign-in for the web app (P3, P5; docs/accounts.md). supabase-js (TD-024) is used here and nowhere else, only for
 * Auth: email and password, and since P5 sign-up and password reset with an emailed numeric code. Configured by the public VITE_SUPABASE_URL and
 * VITE_SUPABASE_PUBLISHABLE_KEY; without them (local development) accounts are simply unavailable.
 *
 * The access token goes to the game server only in request bodies and headers (api.ts, useTableSocket.ts), never in
 * a URL, and is never logged.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? "";

// supabase-js is loaded only where sign-in is set up, in its own chunk, so it never weighs on the first page load.
let client: Promise<SupabaseClient | null> | undefined;
function supabase(): Promise<SupabaseClient | null> {
  client ??= !(URL_ && KEY)
    ? Promise.resolve(null)
    : import("@supabase/supabase-js").then(({ createClient }) => {
        const c = createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "vegas.auth" } });
        c.auth.onAuthStateChange((_event, session) => set({ ready: true, email: session?.user.email ?? null, needsPassword: noPassword(session?.user) }));
        void c.auth.getSession().then(({ data }) => set({ ready: true, email: data.session?.user.email ?? null, needsPassword: noPassword(data.session?.user) }));
        return c;
      });
  return client;
}

export interface AccountState {
  /** Sign-in is set up for this deployment. */
  readonly available: boolean;
  /** The stored session has been read (avoids a flash of "Sign in" for someone already signed in). */
  readonly ready: boolean;
  /** The signed-in account's email, or null. */
  readonly email: string | null;
  /** P5: a verified account that never set a password (A11 "Set a password"). */
  readonly needsPassword: boolean;
}

/**
 * P5: sign-up marks a new account `password_set: false` (user metadata, set when Supabase creates the user) until its
 * first password is saved. Only the screens read it, never a security decision: the account can edit its own metadata.
 * Accounts from before P5 have no mark and have a password.
 */
function noPassword(user: { user_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.user_metadata?.password_set === false;
}

let state: AccountState = { available: Boolean(URL_ && KEY), ready: !(URL_ && KEY), email: null, needsPassword: false };
const listeners = new Set<() => void>();
function set(patch: Partial<AccountState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  void supabase();
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** The current access token (refreshed by supabase-js when due), or null when signed out or unavailable. */
export async function accessToken(): Promise<string | null> {
  const c = await supabase();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session?.access_token ?? null;
}

export type SignInError = "credentials" | "rate" | "network" | "other";

/** `captchaToken`: Turnstile's token (TD-029), required by Supabase once CAPTCHA protection is on. */
export async function signIn(email: string, password: string, captchaToken?: string): Promise<{ ok: true } | { ok: false; error: SignInError }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  try {
    const { error } = await c.auth.signInWithPassword({ email: email.trim(), password, ...(captchaToken ? { options: { captchaToken } } : {}) });
    if (!error) return { ok: true };
    if (error.status === 429 || error.code === "over_request_rate_limit") return { ok: false, error: "rate" };
    if (error.status === 400 || error.code === "invalid_credentials") return { ok: false, error: "credentials" };
    if (!error.status || error.name === "AuthRetryableFetchError") return { ok: false, error: "network" };
    return { ok: false, error: "other" };
  } catch {
    return { ok: false, error: "network" };
  }
}

export type ChangePasswordError = "current" | "same" | "weak" | "rate" | "reauth" | "network" | "other";

/** The shortest new password the dialog accepts (owner, 2026-12-09). The project's Auth setting should match. */
export const MIN_PASSWORD = 10;

/** A reauthentication-required response from GoTrue (the project's "Secure password change" setting, when the session
 *  is not recent): the password update must carry a nonce the user receives by email. */
function needsReauth(e: AuthErr): boolean {
  return e.code === "reauthentication_needed" || /reauthentication/i.test(e.message ?? "");
}

/**
 * A6 · Change password for the signed-in account. The current password is checked by signing in with it (which also
 * keeps the session recent, so Supabase's "Secure password change" does not ask for a code in normal use); it is also
 * sent as `current_password`, which the "Require current password" setting enforces server-side. Then the password is
 * updated and every other device's session is signed out.
 *
 * `nonce`: the code emailed by Supabase when it does ask to reauthenticate (an older session, say). The dialog calls
 * this again with it; `error: "reauth"` means a code was just emailed and is needed to finish.
 */
export async function changePassword(current: string, next: string, captchaToken?: string, nonce?: string): Promise<{ ok: true } | { ok: false; error: ChangePasswordError }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  try {
    const email = (await c.auth.getSession()).data.session?.user.email;
    if (!email) return { ok: false, error: "other" };
    // The sign-in proves the current password (whatever the server settings) and makes the session recent. It needs a
    // Turnstile token like any password sign-in (P5). Skipped on a retry that only carries the emailed reauth code.
    if (!nonce) {
      const check = await c.auth.signInWithPassword({ email, password: current, ...(captchaToken ? { options: { captchaToken } } : {}) });
      if (check.error) {
        if (check.error.status === 429 || check.error.code === "over_request_rate_limit") return { ok: false, error: "rate" };
        if (check.error.status === 400 || check.error.code === "invalid_credentials") return { ok: false, error: "current" };
        if (!check.error.status || check.error.name === "AuthRetryableFetchError") return { ok: false, error: "network" };
        return { ok: false, error: "other" };
      }
    }
    const { error } = await c.auth.updateUser({ password: next, current_password: current, ...(nonce ? { nonce } : {}) });
    if (error) {
      if (error.code === "same_password") return { ok: false, error: "same" };
      if (error.code === "weak_password") return { ok: false, error: "weak" };
      if (error.status === 429 || error.code === "over_request_rate_limit") return { ok: false, error: "rate" };
      // Secure password change on an older session: email a code and ask the dialog to send it back with the change.
      if (needsReauth(error) && !nonce) {
        await c.auth.reauthenticate().catch(() => undefined);
        return { ok: false, error: "reauth" };
      }
      if (needsReauth(error)) return { ok: false, error: "current" }; // a wrong/expired code reuses the "try again" field
      if (!error.status || error.name === "AuthRetryableFetchError") return { ok: false, error: "network" };
      return { ok: false, error: "other" };
    }
    // Someone changing their password may suspect another device has it: those sessions end here.
    await c.auth.signOut({ scope: "others" }).catch(() => undefined);
    return { ok: true };
  } catch {
    return { ok: false, error: "network" };
  }
}

// ---------------------------------------------------------------- P5 · sign-up and reset with an email code

export type CodePurpose = "signup" | "reset";
export type SendCodeError = "invalid" | "rate" | "captcha" | "network" | "other";
export type VerifyCodeError = "wrong" | "expired" | "rate" | "network" | "other";
export type SetPasswordError = "weak" | "same" | "network" | "other";

/** How long a code works (the project's Email OTP expiration, owner 2026-12-23). */
export const CODE_LIFETIME_MS = 5 * 60 * 1000;
/** The wait between codes to one address (the project's minimum interval between emails). */
export const RESEND_AFTER_MS = 60 * 1000;

/** True once a code sent at `sentAt` has reached the end of its lifetime. */
export function codeExpired(sentAt: number, now = Date.now()): boolean {
  return now - sentAt >= CODE_LIFETIME_MS;
}

/** The code field is complete: all digits, within the length the server issues. */
export function codeComplete(code: string): boolean {
  return /^\d{6,8}$/.test(code);
}

type AuthErr = { status?: number | undefined; code?: string | undefined; name?: string | undefined; message?: string | undefined };
const isRate = (e: AuthErr) => e.status === 429 || e.code === "over_request_rate_limit" || e.code === "over_email_send_rate_limit";
const isNetwork = (e: AuthErr) => !e.status || e.name === "AuthRetryableFetchError";

/**
 * Sends an emailed code (A7, A10). Sign-up creates the account if the address is new and otherwise emails the existing
 * one its code; reset emails a code only if an account uses the address. Either way the answer is the same, so nobody
 * learns which addresses have accounts. `retryAfter`: seconds Supabase asks to wait, when it says.
 */
export async function sendCode(email: string, purpose: CodePurpose, captchaToken?: string): Promise<{ ok: true } | { ok: false; error: SendCodeError; retryAfter?: number }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  const address = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, error: "invalid" };
  try {
    const { error } =
      purpose === "signup"
        ? await c.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true, data: { password_set: false }, ...(captchaToken ? { captchaToken } : {}) } })
        : await c.auth.resetPasswordForEmail(address, captchaToken ? { captchaToken } : {});
    if (!error) return { ok: true };
    if (isRate(error)) {
      const wait = /after (\d+) seconds?/.exec(error.message ?? "");
      return wait ? { ok: false, error: "rate", retryAfter: Number(wait[1]) } : { ok: false, error: "rate" };
    }
    if (error.code === "captcha_failed") return { ok: false, error: "captcha" };
    if (error.code === "email_address_invalid" || error.code === "validation_failed") return { ok: false, error: "invalid" };
    if (isNetwork(error)) return { ok: false, error: "network" };
    return { ok: false, error: "other" };
  } catch {
    return { ok: false, error: "network" };
  }
}

/**
 * Checks the code (A8) and signs in. Supabase answers a wrong and an expired code alike (otp_expired); the app tells
 * them apart by how long since the code was sent (owner, 2026-12-12). `needsPassword`: the account has no
 * password yet (a new sign-up, or one that never finished); otherwise this is a reset (owner's change 1: an existing
 * account that went through Create an account gets reset wording, and its other devices are signed out).
 */
export async function verifyCode(email: string, code: string, purpose: CodePurpose, sentAt: number, now = Date.now()): Promise<{ ok: true; needsPassword: boolean } | { ok: false; error: VerifyCodeError }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  try {
    const { data, error } = await c.auth.verifyOtp({ email: email.trim(), token: code, type: purpose === "signup" ? "email" : "recovery" });
    if (!error) return { ok: true, needsPassword: noPassword(data.user) };
    if (isRate(error)) return { ok: false, error: "rate" };
    if (error.code === "otp_expired" || error.status === 403) return { ok: false, error: codeExpired(sentAt, now) ? "expired" : "wrong" };
    if (isNetwork(error)) return { ok: false, error: "network" };
    return { ok: false, error: "other" };
  } catch {
    return { ok: false, error: "network" };
  }
}

/**
 * Saves the password after a code (A9) or from "Set a password" (A11). A reset also signs out the account's other
 * devices, as Change password does.
 */
export async function setPassword(password: string, reset: boolean): Promise<{ ok: true } | { ok: false; error: SetPasswordError }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  try {
    const { error } = await c.auth.updateUser({ password, data: { password_set: true } });
    if (error) {
      if (error.code === "same_password") return { ok: false, error: "same" };
      if (error.code === "weak_password") return { ok: false, error: "weak" };
      if (isNetwork(error)) return { ok: false, error: "network" };
      return { ok: false, error: "other" };
    }
    if (reset) await c.auth.signOut({ scope: "others" }).catch(() => undefined);
    return { ok: true };
  } catch {
    return { ok: false, error: "network" };
  }
}

/** Signs out this browser (its session is revoked in Supabase). Seats held in open tabs stay as they are. */
export async function signOut(): Promise<void> {
  await (await supabase())?.auth.signOut({ scope: "local" });
}

/** The name the account's Avatar takes its initials from (A2): the email before the @, separators as spaces. */
export function avatarName(email: string): string {
  return (email.split("@")[0] ?? "").replace(/[._+-]+/g, " ").trim();
}
