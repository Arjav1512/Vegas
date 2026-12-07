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

/** Signs out this browser (its session is revoked in Supabase). Seats held in open tabs stay as they are. */
export async function signOut(): Promise<void> {
  await (await supabase())?.auth.signOut({ scope: "local" });
}

/** The name the account's Avatar takes its initials from (A2): the email before the @, separators as spaces. */
export function avatarName(email: string): string {
  return (email.split("@")[0] ?? "").replace(/[._+-]+/g, " ").trim();
}
