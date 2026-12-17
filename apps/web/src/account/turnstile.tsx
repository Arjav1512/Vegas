// Cloudflare Turnstile (TD-029, P5): the bot check Supabase Auth asks for on sign-up, sign-in and password reset once
// CAPTCHA protection is on. Cloudflare's script loads only where a dialog needs a token, never on the first page load.
// Managed widget, interaction-only: nothing shows unless Cloudflare wants the person to act. Each token works once,
// so the widget is reset after every use. Without VITE_TURNSTILE_SITE_KEY (local development, the end-to-end tests
// against the fake Auth) no token is asked for.
import { useCallback, useEffect, useRef, type ReactNode } from "react";

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;
function load(): Promise<TurnstileApi> {
  loading ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const captchaOn = SITE_KEY !== "";

/**
 * `slot`: where the widget draws (inside the form, CaptchaSlot); `token()`: a fresh token, or undefined when CAPTCHA
 * is off or Cloudflare can't be reached (Supabase then refuses with captcha_failed, and the dialog says so).
 */
export function useTurnstile(): { slot: ReactNode; token: () => Promise<string | undefined> } {
  const el = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const api = useRef<TurnstileApi | null>(null);
  const current = useRef<string | null>(null);
  const waiting = useRef<((t: string | undefined) => void)[]>([]);

  useEffect(() => {
    if (!captchaOn) return;
    let gone = false;
    load()
      .then((t) => {
        if (gone || !el.current) return;
        api.current = t;
        widget.current = t.render(el.current, {
          sitekey: SITE_KEY,
          theme: "dark",
          appearance: "interaction-only",
          callback: (token: string) => {
            current.current = token;
            for (const w of waiting.current.splice(0)) w(token);
          },
          "expired-callback": () => {
            current.current = null;
          },
          "error-callback": () => {
            for (const w of waiting.current.splice(0)) w(undefined);
          },
        });
      })
      .catch(() => {
        for (const w of waiting.current.splice(0)) w(undefined);
      });
    return () => {
      gone = true;
      if (api.current && widget.current) api.current.remove(widget.current);
    };
  }, []);

  const token = useCallback(async (): Promise<string | undefined> => {
    if (!captchaOn) return undefined;
    const ready =
      current.current ??
      (await new Promise<string | undefined>((resolve) => {
        waiting.current.push(resolve);
        setTimeout(() => resolve(undefined), 60_000); // Cloudflare never answered: let Supabase refuse it
      }));
    // One use per token: ask Cloudflare for the next one now.
    current.current = null;
    if (api.current && widget.current) api.current.reset(widget.current);
    return ready;
  }, []);

  return { slot: captchaOn ? <div ref={el} /> : null, token };
}
