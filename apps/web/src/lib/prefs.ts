/**
 * Personal settings (docs/design-system/screens/P4SettingsPrefs.md), kept in this browser's localStorage. Never sent to
 * the server. The table theme is each viewer's own choice (RQ-41, RQ-39 as amended by RQ-62).
 */
import { useEffect, useState } from "react";
import { DEFAULT_THEME, MOTION, THEMES, TOKENS, type ThemeName } from "../styles/tokens";

export type AnimationSpeed = "off" | "normal" | "fast";

export interface Prefs {
  /** Table theme: felt, accent and (when matched) deck. */
  readonly theme: ThemeName;
  /** Use the theme's deck (Jade and Oxblood two-colour, Ink and Carbon four-colour) instead of `fourColour`. */
  readonly matchDeck: boolean;
  readonly sound: boolean;
  readonly volume: number; // 0..1
  /** Four-colour deck; used only when `matchDeck` is off. */
  readonly fourColour: boolean;
  readonly animation: AnimationSpeed;
  readonly largerCards: boolean;
  /** Big rank and suit filling the card face, readable across the room. */
  readonly largeIndex: boolean;
  /** F / K / C / R / Enter / Esc in the action area. */
  readonly shortcuts: boolean;
  /** Your-turn alert (P4, NEW): the chime and "Your turn" in the tab title when the action comes to you. */
  readonly turnAlert: boolean;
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
  return { theme: DEFAULT_THEME, matchDeck: true, sound: true, volume: 0.7, fourColour: false, animation: reducedMotion ? "off" : "normal", largerCards: false, largeIndex: false, shortcuts: true, turnAlert: true };
}

export function parsePrefs(raw: string | null, reducedMotion = systemReducedMotion()): Prefs {
  const d = defaultPrefs(reducedMotion);
  if (!raw) return d;
  try {
    const o = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    return {
      theme: typeof o.theme === "string" && (THEMES as readonly string[]).includes(o.theme) ? (o.theme as ThemeName) : d.theme,
      matchDeck: typeof o.matchDeck === "boolean" ? o.matchDeck : d.matchDeck,
      sound: typeof o.sound === "boolean" ? o.sound : d.sound,
      volume: typeof o.volume === "number" && o.volume >= 0 && o.volume <= 1 ? o.volume : d.volume,
      fourColour: typeof o.fourColour === "boolean" ? o.fourColour : d.fourColour,
      animation: o.animation === "off" || o.animation === "normal" || o.animation === "fast" ? o.animation : d.animation,
      largerCards: typeof o.largerCards === "boolean" ? o.largerCards : d.largerCards,
      largeIndex: typeof o.largeIndex === "boolean" ? o.largeIndex : d.largeIndex,
      shortcuts: typeof o.shortcuts === "boolean" ? o.shortcuts : d.shortcuts,
      turnAlert: typeof o.turnAlert === "boolean" ? o.turnAlert : d.turnAlert,
    };
  } catch {
    return d;
  }
}

/** Multiplier applied to every animation duration and delay (motion.speedMultiplier). 0 means no motion. */
export function speedFactor(speed: AnimationSpeed): number {
  return MOTION.speedMultiplier[speed];
}

/** The deck actually drawn: the theme's deck when matched, otherwise the viewer's own choice. */
export function effectiveFourColour(p: Prefs): boolean {
  return p.matchDeck ? TOKENS.theme[p.theme].deck === "four-colour" : p.fourColour;
}

/**
 * Puts the viewer's choices on the document root so the token CSS applies them: data-theme picks the
 * theme block, data-motion the animation speed (the system's reduced-motion setting forces "off"),
 * data-deck the suit colours, data-large-index and data-larger-cards the card faces.
 */
export function applyPrefsToRoot(p: Prefs, root: HTMLElement, reducedMotion = systemReducedMotion()): void {
  root.dataset.theme = p.theme;
  root.dataset.motion = reducedMotion ? "off" : p.animation;
  root.dataset.deck = effectiveFourColour(p) ? "four-colour" : "two-colour";
  root.dataset.largeIndex = String(p.largeIndex);
  root.dataset.largerCards = String(p.largerCards);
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
  if (typeof document !== "undefined") applyPrefsToRoot(current, document.documentElement);
  for (const l of listeners) l(current);
}

/** Applies the stored preferences once at startup, and again when the system's reduced-motion setting changes. */
export function installPrefsOnRoot(): void {
  applyPrefsToRoot(getPrefs(), document.documentElement);
  window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener?.("change", () => applyPrefsToRoot(getPrefs(), document.documentElement));
}

export function usePrefs(): Prefs {
  const [p, setP] = useState(getPrefs);
  useEffect(() => {
    listeners.add(setP);
    return () => void listeners.delete(setP);
  }, []);
  return p;
}
