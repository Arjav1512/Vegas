/** Personal settings (design.md §5.10), kept in this browser's localStorage. Never sent to the server. */
import { useEffect, useState } from "react";

export type AnimationSpeed = "off" | "normal" | "fast";

export interface Prefs {
  readonly sound: boolean;
  readonly volume: number; // 0..1
  readonly fourColour: boolean;
  readonly animation: AnimationSpeed;
  readonly largerCards: boolean;
  /** Big rank and suit filling the card face, readable across the room. */
  readonly largeIndex: boolean;
  /** F / K / C / R / Enter / Esc in the action area. */
  readonly shortcuts: boolean;
}

const KEY = "vegas.prefs.v1";

function systemReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * Defaults: sound on at 70% (owner decision RQ-58, resolving OQ-8), animations off when the system asks for reduced
 * motion (design.md §10), keyboard shortcuts on.
 */
export function defaultPrefs(reducedMotion = systemReducedMotion()): Prefs {
  return { sound: true, volume: 0.7, fourColour: false, animation: reducedMotion ? "off" : "normal", largerCards: false, largeIndex: false, shortcuts: true };
}

export function parsePrefs(raw: string | null, reducedMotion = systemReducedMotion()): Prefs {
  const d = defaultPrefs(reducedMotion);
  if (!raw) return d;
  try {
    const o = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    return {
      sound: typeof o.sound === "boolean" ? o.sound : d.sound,
      volume: typeof o.volume === "number" && o.volume >= 0 && o.volume <= 1 ? o.volume : d.volume,
      fourColour: typeof o.fourColour === "boolean" ? o.fourColour : d.fourColour,
      animation: o.animation === "off" || o.animation === "normal" || o.animation === "fast" ? o.animation : d.animation,
      largerCards: typeof o.largerCards === "boolean" ? o.largerCards : d.largerCards,
      largeIndex: typeof o.largeIndex === "boolean" ? o.largeIndex : d.largeIndex,
      shortcuts: typeof o.shortcuts === "boolean" ? o.shortcuts : d.shortcuts,
    };
  } catch {
    return d;
  }
}

/** Multiplier applied to every animation duration and delay. 0 means no motion. */
export function speedFactor(speed: AnimationSpeed): number {
  return speed === "off" ? 0 : speed === "fast" ? 0.55 : 1;
}

const listeners = new Set<(p: Prefs) => void>();
let current: Prefs | null = null;

export function getPrefs(): Prefs {
  current ??= parsePrefs(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
  return current;
}

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...getPrefs(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  for (const l of listeners) l(current);
}

export function usePrefs(): Prefs {
  const [p, setP] = useState(getPrefs);
  useEffect(() => {
    listeners.add(setP);
    return () => void listeners.delete(setP);
  }, []);
  return p;
}
