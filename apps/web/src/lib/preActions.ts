/**
 * Pre-actions (chosen before your turn) and keyboard shortcuts for the action area
 * (docs/design-system/components/pre-action-toggle.md, foundations §7.3).
 * Pure functions, unit-tested. The server still validates every action that is finally sent.
 */
import type { LegalView } from "@vegas/protocol";

/** "call" calls exactly the amount shown when it was chosen; it is dropped if anyone bets more. */
export type PreAction = "checkFold" | "check" | "call" | "callAny" | "fold";
export type ActionIntent = "FOLD" | "CHECK" | "CALL";

/** What a pre-action does when your turn arrives, or null to do nothing (and let you choose). */
export function resolvePreAction(pre: PreAction | null, legal: LegalView): ActionIntent | null {
  if (!pre) return null;
  if (pre === "checkFold") return legal.canCheck ? "CHECK" : "FOLD";
  if (pre === "check") return legal.canCheck ? "CHECK" : null;
  // "Fold" is offered only facing a bet; never fold when checking is free.
  if (pre === "fold") return legal.canCheck ? "CHECK" : "FOLD";
  // "call" survives only while the bet is unchanged (keepPreAction), so calling here is what was chosen.
  return legal.canCheck ? "CHECK" : "CALL";
}

/**
 * Keeps or drops a pending pre-action when the table changes: all reset on a new street or hand; "Check" and
 * "Call 20" are dropped as soon as someone bets or raises (you now face a different decision); "Check / Fold"
 * and "Call any" persist.
 */
export function keepPreAction(pre: PreAction | null, before: { key: string; currentBet: number }, after: { key: string; currentBet: number }): PreAction | null {
  if (!pre) return null;
  if (before.key !== after.key) return null;
  if ((pre === "check" || pre === "call") && after.currentBet > before.currentBet) return null;
  return pre;
}

export type ShortcutCommand = ActionIntent | "OPEN_RAISE" | "CONFIRM" | "CANCEL";

/** What each pre-action does, for the rule line under the toggles. */
export const PRE_ACTION_RULES: Readonly<Record<PreAction, string>> = {
  checkFold: "Checks if it can. Folds if anyone bets.",
  check: "Checks. Clears if anyone bets.",
  call: "Clears if the amount to call changes.",
  callAny: "Calls any bet, including all-in.",
  fold: "Folds on your turn.",
};

/**
 * The three pre-action toggles, in the same slots as Fold, Call and Raise. No bet facing: Check / Fold (F), Check (K),
 * Call any (A). Facing a bet: Fold (F), Call N (C), Call any (A). C always calls a specific amount; A always means
 * "Call any" (owner, 2026-12-05).
 */
export function preActionOptions(toCall: number): Array<{ id: PreAction; label: string; key: string; rule: string }> {
  const opts: Array<[PreAction, string, string]> =
    toCall > 0
      ? [
          ["fold", "Fold", "F"],
          ["call", `Call ${toCall}`, "C"],
          ["callAny", "Call any", "A"],
        ]
      : [
          ["checkFold", "Check / Fold", "F"],
          ["check", "Check", "K"],
          ["callAny", "Call any", "A"],
        ];
  return opts.map(([id, label, key]) => ({ id, label, key, rule: PRE_ACTION_RULES[id] }));
}

/** The pre-action a key picks while someone else acts, or null. */
export function preActionForKey(key: string, toCall: number): PreAction | null {
  const k = key.toLowerCase();
  return preActionOptions(toCall).find((o) => o.key.toLowerCase() === k)?.id ?? null;
}

/**
 * Your turn: F fold, K check, C call, R bet or raise (focus moves to the amount), Enter confirm, Esc cancel.
 * K is the only key that checks; C only ever calls, so it does nothing when there is nothing to call.
 */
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
