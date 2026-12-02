import type { LegalView, TableView } from "@vegas/protocol";
import { useEffect, useRef, useState } from "react";
import { clampAmount, formatChips, stepAmount } from "../lib/amount";

type Act = (action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number) => void;

/**
 * Exactly three buttons built from the server's legal actions (design.md §4.10): Fold (outline),
 * Check/Call (primary), Bet/Raise (secondary) with an amount field, −/+ and clamped presets.
 * All-in is only ever a preset, never a separate button. Menu items never live here.
 */
export function ActionBar({ view, legal, pending, onAct }: { view: TableView; legal: LegalView | null; pending: boolean; onAct: Act }) {
  const [amount, setAmount] = useState(0);
  const [confirmFold, setConfirmFold] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const turnKey = `${view.handNumber}:${view.hand?.street}:${view.hand?.currentBet}:${legal ? "me" : "x"}`;

  useEffect(() => {
    setConfirmFold(false);
    if (legal?.raise) setAmount(legal.raise.min);
  }, [turnKey]);

  const raise = legal?.raise ?? null;
  const step = view.config.bigBlind;
  const raiseTo = raise ? clampAmount(amount, raise.min, raise.max) : 0;
  const isAllIn = Boolean(raise && legal && raiseTo === legal.allInTo);

  const fold = () => {
    if (!legal) return;
    if (legal.canCheck && !confirmFold) {
      setConfirmFold(true);
      return;
    }
    onAct("FOLD");
  };
  const checkCall = () => legal && onAct(legal.canCheck ? "CHECK" : "CALL");
  const doRaise = () => raise && onAct(isAllIn ? "ALL_IN" : raise.kind, isAllIn ? undefined : raiseTo);

  useEffect(() => {
    if (!legal) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement;
      if (pending) return;
      if (e.key === "Enter" && typing && raise) return doRaise();
      if (typing) return;
      if (e.key === "f" || e.key === "F") fold();
      else if (e.key === "c" || e.key === "C") checkCall();
      else if ((e.key === "r" || e.key === "R") && raise) inputRef.current?.focus();
      else if (e.key === "Escape") setConfirmFold(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!legal) return null;
  const callText = legal.canCheck ? "Check" : `Call ${formatChips(legal.callAmount)}`;
  return (
    <div className="action-bar" role="group" aria-label="Your action">
      <div className="action-buttons">
        <button className="btn btn-fold" disabled={pending} onClick={fold} aria-keyshortcuts="F">
          {confirmFold ? "Fold instead of check?" : "Fold"}
        </button>
        <button className="btn btn-primary" disabled={pending} onClick={checkCall} aria-keyshortcuts="C">
          {callText}
        </button>
        {raise && (
          <button className="btn btn-raise" disabled={pending} onClick={doRaise} aria-keyshortcuts="R">
            {isAllIn ? `All-in ${formatChips(raiseTo)}` : `${raise.kind === "BET" ? "Bet" : "Raise to"} ${formatChips(raiseTo)}`}
          </button>
        )}
      </div>
      {raise && (
        <div className="raise-controls">
          <button className="btn btn-step" aria-label="Less" disabled={pending || raiseTo <= raise.min} onClick={() => setAmount(stepAmount(raiseTo, -step, raise.min, raise.max))}>
            −
          </button>
          <input
            ref={inputRef}
            className="amount"
            type="number"
            inputMode="numeric"
            min={raise.min}
            max={raise.max}
            step={1}
            value={amount}
            aria-label={`${raise.kind === "BET" ? "Bet" : "Raise to"} amount, ${raise.min} to ${raise.max}`}
            onChange={(e) => setAmount(Number(e.target.value))}
            onBlur={() => setAmount(raiseTo)}
          />
          <button className="btn btn-step" aria-label="More" disabled={pending || raiseTo >= raise.max} onClick={() => setAmount(stepAmount(raiseTo, step, raise.min, raise.max))}>
            +
          </button>
          <div className="presets">
            {legal.presets.map((p) => (
              <button key={p.label} className={`btn btn-preset${raiseTo === p.amount ? " active" : ""}`} disabled={pending} onClick={() => setAmount(p.amount)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
