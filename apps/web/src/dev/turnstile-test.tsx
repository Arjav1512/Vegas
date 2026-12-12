// Dev-only (review pack): Cloudflare Turnstile with its published test site key that always asks for interaction, so
// the frame shows the check as a person would see it. Never bundled by `vite build`.
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string };
  }
}
const FORCE_INTERACTIVE = "3x00000000000000000000FF";

export function TurnstileTest() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const draw = () => ref.current && window.turnstile?.render(ref.current, { sitekey: FORCE_INTERACTIVE, theme: "dark", appearance: "interaction-only" });
    if (window.turnstile) return void draw();
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = draw;
    document.head.appendChild(s);
  }, []);
  return <div ref={ref} />;
}
