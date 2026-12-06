// A number that counts from one value to its new one over a moment of the plan (#3 the pot during the gather, #4 a
// stack as the award chips land), played by lib/motion.ts. The text is set through innerHTML so GSAP never writes
// into a text node that React manages; without a count it simply shows the value.
import { useLayoutEffect, useRef } from "react";
import { countUp } from "../../lib/motion";

export interface Count {
  readonly from: number;
  readonly delayMs: number;
  readonly durationMs: number;
  /** The plan key: each moment counts once. */
  readonly key: number;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function CountingNumber({ value, count }: { readonly value: string; readonly count?: Count | null | undefined }) {
  const ref = useRef<HTMLSpanElement>(null);
  const to = /^[\d,]+$/.test(value) ? Number(value.replace(/,/g, "")) : null;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !count || to === null || count.from === to) return;
    const format = value.includes(",") ? (n: number) => n.toLocaleString("en-US") : (n: number) => String(n);
    const tween = countUp(el, count.from, to, { delayMs: count.delayMs, durationMs: count.durationMs, format });
    return () => {
      tween?.kill();
      el.textContent = value;
    };
    // The count plays once per moment (its key); the value it ends on is part of that moment.
  }, [count?.key]);
  return <span ref={ref} dangerouslySetInnerHTML={{ __html: esc(value) }} />;
}
