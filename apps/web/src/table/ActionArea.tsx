import type { LegalView, TableView } from "@vegas/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clampAmount, formatChips, stepAmount } from "../lib/amount";
import { usePrefs } from "../lib/prefs";
import { keepPreAction, resolvePreAction, shortcutFor, type PreAction } from "../lib/preActions";

type Act = (action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number) => void;

/**
 * The action area (design.md §4.10): large buttons, bottom-right on desktop and full width on phones, each with its
 * shortcut letter. Raise opens the raise controls. When it is not your turn it offers pre-actions that run when your
 * turn arrives. Everything is built from server state; the server validates every action.
 */
export function ActionArea({ view, pending, onAct, serverNow }: { view: TableView; pending: boolean; onAct: Act; serverNow: () => number }) {
  const prefs = usePrefs();
  const legal = view.legal;
  const hand = view.hand;
  const mine = hand?.seats.find((s) => s.seat === view.you.seat);
  const canPreAct = Boolean(hand && hand.status === "BETTING" && mine && !mine.folded && !mine.allIn && !legal);
  const [pre, setPre] = useState<PreAction | null>(null);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const tableKey = `${view.handNumber}:${hand?.street ?? ""}`;
  const last = useRef({ key: tableKey, currentBet: hand?.currentBet ?? 0 });

  // Drop or keep the pre-action as the table changes.
  useEffect(() => {
    const now = { key: tableKey, currentBet: hand?.currentBet ?? 0 };
    setPre((p) => keepPreAction(p, last.current, now));
    last.current = now;
  }, [tableKey, hand?.currentBet]);

  // Your turn arrives: run the pre-action, if any.
  useEffect(() => {
    if (!legal) return;
    const intent = resolvePreAction(pre, legal);
    setPre(null);
    setRaiseOpen(false);
    if (legal.raise) setAmount(legal.raise.min);
    if (intent) onAct(intent);
    // only when a new turn arrives
  }, [legal !== null, view.handNumber, hand?.street, hand?.currentBet]);

  const raise = legal?.raise ?? null;
  const raiseTo = raise ? clampAmount(amount, raise.min, raise.max) : 0;
  const isAllIn = Boolean(raise && legal && raiseTo === legal.allInTo);
  const confirmRaise = () => {
    if (!raise) return;
    onAct(isAllIn ? "ALL_IN" : raise.kind, isAllIn ? undefined : raiseTo);
    setRaiseOpen(false);
  };

  useEffect(() => {
    if (!legal || !prefs.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (pending || e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = e.target instanceof HTMLInputElement && e.target !== inputRef.current;
      if (typing) return;
      const cmd = shortcutFor(e.key, legal, raiseOpen);
      if (!cmd) return;
      e.preventDefault();
      if (cmd === "OPEN_RAISE") {
        setRaiseOpen(true);
        setTimeout(() => inputRef.current?.select(), 0);
      } else if (cmd === "CONFIRM") confirmRaise();
      else if (cmd === "CANCEL") setRaiseOpen(false);
      else onAct(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (canPreAct) {
    const toCall = hand ? hand.currentBet - (mine?.streetContribution ?? 0) : 0;
    const options: Array<[PreAction, string]> = toCall > 0 ? [["checkFold", "Check / Fold"], ["callAny", "Call any"]] : [["checkFold", "Check / Fold"], ["check", "Check"], ["callAny", "Call any"]];
    return (
      <div className="action-area pre" role="group" aria-label="Pre-actions">
        {options.map(([id, label]) => (
          <button key={id} className={`btn btn-pre${pre === id ? " on" : ""}`} aria-pressed={pre === id} onClick={() => setPre(pre === id ? null : id)}>
            <span className="tick" aria-hidden="true">
              {pre === id ? "✓" : ""}
            </span>
            {label}
          </button>
        ))}
      </div>
    );
  }
  if (!legal) return null;

  const shortcut = (letter: string) => (prefs.shortcuts ? <kbd className="kbd">{letter}</kbd> : null);
  return (
    <div className="action-area" role="group" aria-label="Your action">
      <div className="your-turn" aria-live="assertive">
        YOUR TURN
        {view.turn?.timeBank && <span className="timebank-on">Time bank activated</span>}
        {view.turn && <Countdown deadline={view.turn.deadline} serverNow={serverNow} />}
      </div>
      {raiseOpen && raise ? (
        <div className="raise-panel" role="group" aria-label={raise.kind === "BET" ? "Bet amount" : "Raise amount"}>
          <div className="raise-row">
            <button className="btn btn-step" aria-label="Less" disabled={raiseTo <= raise.min} onClick={() => setAmount(stepAmount(raiseTo, -view.config.bigBlind, raise.min, raise.max))}>
              −
            </button>
            <input
              ref={inputRef}
              className="amount"
              inputMode="numeric"
              value={amount}
              aria-label={`${raise.kind === "BET" ? "Bet" : "Raise to"}, ${raise.min} to ${raise.max}`}
              onChange={(e) => setAmount(Number(e.target.value.replace(/[^0-9]/g, "")) || 0)}
              onBlur={() => setAmount(raiseTo)}
            />
            <button className="btn btn-step" aria-label="More" disabled={raiseTo >= raise.max} onClick={() => setAmount(stepAmount(raiseTo, view.config.bigBlind, raise.min, raise.max))}>
              +
            </button>
          </div>
          <input className="raise-slider" type="range" min={raise.min} max={raise.max} value={raiseTo} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Amount slider" />
          <div className="presets">
            {legal.presets.map((p) => (
              <button key={p.label} className={`btn btn-preset${raiseTo === p.amount ? " active" : ""}`} onClick={() => setAmount(p.amount)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="raise-confirm">
            <button className="btn btn-act btn-fold" onClick={() => setRaiseOpen(false)}>
              Cancel{shortcut("Esc")}
            </button>
            <button className="btn btn-act btn-raise" disabled={pending} onClick={confirmRaise}>
              {isAllIn ? `All-in ${formatChips(raiseTo)}` : `${raise.kind === "BET" ? "Bet" : "Raise to"} ${formatChips(raiseTo)}`}
              {shortcut("Enter")}
            </button>
          </div>
        </div>
      ) : (
        <div className="act-buttons">
          {raise && (
            <button className="btn btn-act btn-raise" disabled={pending} onClick={() => setRaiseOpen(true)}>
              {raise.kind === "BET" ? "Bet" : "Raise"}
              {shortcut("R")}
            </button>
          )}
          <button className="btn btn-act btn-primary" disabled={pending} onClick={() => onAct(legal.canCheck ? "CHECK" : "CALL")}>
            {legal.canCheck ? "Check" : `Call ${formatChips(legal.callAmount)}`}
            {shortcut(legal.canCheck ? "K" : "C")}
          </button>
          <FoldButton legal={legal} pending={pending} onFold={() => onAct("FOLD")} shortcut={shortcut("F")} />
        </div>
      )}
    </div>
  );
}

function FoldButton({ legal, pending, onFold, shortcut }: { legal: LegalView; pending: boolean; onFold: () => void; shortcut: ReactNode }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <button
      className="btn btn-act btn-fold"
      disabled={pending}
      onClick={() => {
        if (legal.canCheck && !confirm) setConfirm(true);
        else onFold();
      }}
    >
      {confirm ? "Fold instead of check?" : "Fold"}
      {shortcut}
    </button>
  );
}

function Countdown({ deadline, serverNow }: { deadline: number; serverNow: () => number }) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, [serverNow]);
  const secs = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className={`turn-secs${secs <= 5 ? " low" : ""}`}>{secs}s</span>;
}
