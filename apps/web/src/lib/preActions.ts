/**
 * Pre-actions (chosen before your turn) and keyboard shortcuts for the action area (design.md §4.10).
 * Pure functions, unit-tested. The server still validates every action that is finally sent.
 */
import type { LegalView } from "@vegas/protocol";

export type PreAction = "checkFold" | "check" | "callAny";
export type ActionIntent = "FOLD" | "CHECK" | "CALL";

/** What a pre-action does when your turn arrives, or null to do nothing (and let you choose). */
export function resolvePreAction(pre: PreAction | null, legal: LegalView): ActionIntent | null {
  if (!pre) return null;
  if (pre === "checkFold") return legal.canCheck ? "CHECK" : "FOLD";
  if (pre === "check") return legal.canCheck ? "CHECK" : null;
  return legal.canCheck ? "CHECK" : "CALL";
}

/**
 * Keeps or drops a pending pre-action when the table changes: all reset on a new street or hand; "Check" is
 * dropped as soon as someone bets (you now face a decision); "Check / Fold" and "Call any" persist.
 */
export function keepPreAction(pre: PreAction | null, before: { key: string; currentBet: number }, after: { key: string; currentBet: number }): PreAction | null {
  if (!pre) return null;
  if (before.key !== after.key) return null;
  if (pre === "check" && after.currentBet > before.currentBet) return null;
  return pre;
}

export type ShortcutCommand = ActionIntent | "OPEN_RAISE" | "CONFIRM" | "CANCEL";

/** F fold, K check, C call, R raise (opens the raise controls), Enter confirm, Esc cancel. */
export function shortcutFor(key: string, legal: LegalView, raiseOpen: boolean): ShortcutCommand | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (raiseOpen) {
    if (k === "Enter") return "CONFIRM";
    if (k === "Escape") return "CANCEL";
    return null;
  }
  if (k === "f") return "FOLD";
  if (k === "k" && legal.canCheck) return "CHECK";
  if (k === "c" && !legal.canCheck) return "CALL";
  if (k === "r" && legal.raise) return "OPEN_RAISE";
  return null;
}
