/**
 * Sign-in for the web app (P3; docs/accounts.md). supabase-js (TD-024) is used here and nowhere else, only for Auth:
 * email and password, sign-up closed (RQ-82). Configured by the public VITE_SUPABASE_URL and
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
        c.auth.onAuthStateChange((_event, session) => set({ ready: true, email: session?.user.email ?? null }));
        void c.auth.getSession().then(({ data }) => set({ ready: true, email: data.session?.user.email ?? null }));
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
}

let state: AccountState = { available: Boolean(URL_ && KEY), ready: !(URL_ && KEY), email: null };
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

export async function signIn(email: string, password: string): Promise<{ ok: true } | { ok: false; error: SignInError }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  try {
    const { error } = await c.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return { ok: true };
    if (error.status === 429 || error.code === "over_request_rate_limit") return { ok: false, error: "rate" };
    if (error.status === 400 || error.code === "invalid_credentials") return { ok: false, error: "credentials" };
    if (!error.status || error.name === "AuthRetryableFetchError") return { ok: false, error: "network" };
    return { ok: false, error: "other" };
  } catch {
    return { ok: false, error: "network" };
  }
}

export type ChangePasswordError = "current" | "same" | "weak" | "rate" | "network" | "other";

/** The shortest new password the dialog accepts (owner, 2026-12-09). The project's Auth setting should match. */
export const MIN_PASSWORD = 10;

/**
 * A6 · Change password for the signed-in account. Supabase's update needs only the session, so the current password
 * is checked first by signing in with it (which also makes the session recent, as Supabase's "secure password
 * change" asks). Then the password is updated, and every other device's session is signed out.
 */
export async function changePassword(current: string, next: string): Promise<{ ok: true } | { ok: false; error: ChangePasswordError }> {
  const c = await supabase();
  if (!c) return { ok: false, error: "other" };
  try {
    const email = (await c.auth.getSession()).data.session?.user.email;
    if (!email) return { ok: false, error: "other" };
    const check = await c.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      if (check.error.status === 429 || check.error.code === "over_request_rate_limit") return { ok: false, error: "rate" };
      if (check.error.status === 400 || check.error.code === "invalid_credentials") return { ok: false, error: "current" };
      if (!check.error.status || check.error.name === "AuthRetryableFetchError") return { ok: false, error: "network" };
      return { ok: false, error: "other" };
    }
    const { error } = await c.auth.updateUser({ password: next, current_password: current });
    if (error) {
      if (error.code === "same_password") return { ok: false, error: "same" };
      if (error.code === "weak_password") return { ok: false, error: "weak" };
      if (error.status === 429 || error.code === "over_request_rate_limit") return { ok: false, error: "rate" };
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

/** Signs out this browser (its session is revoked in Supabase). Seats held in open tabs stay as they are. */
export async function signOut(): Promise<void> {
  await (await supabase())?.auth.signOut({ scope: "local" });
}

/** The name the account's Avatar takes its initials from (A2): the email before the @, separators as spaces. */
export function avatarName(email: string): string {
  return (email.split("@")[0] ?? "").replace(/[._+-]+/g, " ").trim();
}
