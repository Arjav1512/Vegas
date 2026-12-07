import { useEffect, useState } from "react";

/**
 * How much of the bottom of the window the on-screen keyboard covers, in px (0 without one). Phone browsers overlay
 * the keyboard instead of resizing the page, so a bottom sheet with a focused field would have its footer (Sign in,
 * Cancel, Keep it, Not now) hidden behind it. Dialog sheets lift themselves by this much (panels.tsx Sheet).
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      // Small changes are the browser's own toolbars, not a keyboard.
      setInset(covered > 80 ? Math.round(covered) : 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}
