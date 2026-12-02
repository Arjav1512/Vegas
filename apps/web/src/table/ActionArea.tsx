import type { LegalView, TableView } from "@vegas/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clampAmount, formatChips, stepAmount } from "../lib/amount";
import { usePrefs } from "../lib/prefs";
import { keepPreAction, preActionOptions, resolvePreAction, shortcutFor, type PreAction } from "../lib/preActions";

type Act = (action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number) => void;

/**
 * The action panel (design.md §4.10): docked bottom-right on wide screens, full width on narrow ones. On your turn:
 * Fold, Check/Call and Bet/Raise with amounts and shortcut badges, the turn timer along the top edge, and a raise
 * panel that opens above the buttons. Not your turn: pre-action pills in the same three slots, so nothing moves when
 * your turn arrives. Built only from server state; the server validates every action.
 */
export function ActionArea({ view, pending, onAct, serverNow }: { view: TableView; pending: boolean; onAct: Act; serverNow: () => number }) {
  const prefs = usePrefs();
  const legal = view.legal;
  const hand = view.hand;
  const mine = hand?.seats.find((s) => s.seat === view.you.seat);
  const canPreAct = Boolean(hand && hand.status === "BETTING" && mine && !mine.folded && !mine.allIn && !legal);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const now = { key: `${view.handNumber}:${hand?.street ?? ""}`, currentBet: hand?.currentBet ?? 0 };
  // The pre-action is stored with the table state it was chosen in, and checked against the current state on every
  // render and at the moment the turn arrives (never through a later effect, which would run too late).
  const [chosen, setChosen] = useState<{ pre: PreAction; key: string; currentBet: number } | null>(null);
  const pre = chosen ? keepPreAction(chosen.pre, chosen, now) : null;
  const setPre = (p: PreAction | null) => setChosen(p ? { pre: p, ...now } : null);

  // Your turn arrives: run the pre-action, if it still applies, and reset the raise controls.
  useEffect(() => {
    if (!legal) return;
    const intent = resolvePreAction(pre, legal);
    setChosen(null);
    setRaiseOpen(false);
    if (legal.raise) setAmount(legal.raise.min);
    if (intent) onAct(intent);
    // only when a new turn arrives
  }, [legal !== null, view.handNumber, hand?.street, hand?.currentBet]);

  const raise = legal?.raise ?? null;
  const raiseTo = raise ? clampAmount(amount, raise.min, raise.max) : 0;
  const isAllIn = Boolean(raise && legal && raiseTo === legal.allInTo);
  const openRaise = () => {
    setRaiseOpen(true);
    setTimeout(() => inputRef.current?.select(), 0);
  };
  const confirmRaise = () => {
    if (!raise) return;
    onAct(isAllIn ? "ALL_IN" : raise.kind, isAllIn ? undefined : raiseTo);
    setRaiseOpen(false);
  };

  useEffect(() => {
    if (!legal || !prefs.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (pending || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement && e.target !== inputRef.current) return;
      const cmd = shortcutFor(e.key, legal, raiseOpen);
      if (!cmd) return;
      e.preventDefault();
      if (cmd === "OPEN_RAISE") openRaise();
      else if (cmd === "CONFIRM") confirmRaise();
      else if (cmd === "CANCEL") setRaiseOpen(false);
      else onAct(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (canPreAct) {
    const toCall = hand ? hand.currentBet - (mine?.streetContribution ?? 0) : 0;
    return (
      <div className="action-dock">
        <div className="action-panel pre" role="group" aria-label="Pre-actions: chosen now, played when your turn comes">
          <div className="act-row">
            {preActionOptions(toCall).map(({ id, label }) => (
              <button key={id} className={`act-btn pill${pre === id ? " on" : ""}`} aria-pressed={pre === id} onClick={() => setPre(pre === id ? null : id)}>
                <span className="pill-tick" aria-hidden="true">
                  {pre === id && <CheckIcon />}
                </span>
                <span className="act-label">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (!legal) return null;

  const badge = (key: string) => (prefs.shortcuts ? <kbd className="kbd">{key}</kbd> : null);
  const raiseLabel = raise ? (isAllIn ? `All-in ${formatChips(raiseTo)}` : raise.kind === "BET" ? `Bet ${formatChips(raiseTo)}` : `Raise to ${formatChips(raiseTo)}`) : "";
  return (
    <div className="action-dock">
      <div className="turn-tag" aria-live="assertive">
        Your turn
        {view.turn && <Countdown deadline={view.turn.deadline} serverNow={serverNow} />}
        {view.turn?.timeBank && <span className="timebank-on">Time bank</span>}
      </div>
      <div className="action-panel turn" role="group" aria-label="Your action">
        {view.turn && (
          <PanelTimer
            key={view.turn.timeBank ? "bank" : "normal"}
            deadline={view.turn.deadline}
            totalSec={view.turn.timeBank ? Math.max(1, view.you.timeBankSec) : view.config.actionTimeoutSec}
            bank={view.turn.timeBank}
            serverNow={serverNow}
          />
        )}
        {raiseOpen && raise && (
          <div className="raise-panel" role="group" aria-label={raise.kind === "BET" ? "Bet amount" : "Raise amount"}>
            <div className="presets">
              {legal.presets.map((p) => (
                <button key={p.label} className={`preset-pill${raiseTo === p.amount ? " active" : ""}`} aria-pressed={raiseTo === p.amount} onClick={() => setAmount(p.amount)}>
                  {p.label}
                </button>
              ))}
            </div>
            <div className="raise-row">
              <button className="step-btn" aria-label="Less" disabled={raiseTo <= raise.min} onClick={() => setAmount(stepAmount(raiseTo, -view.config.bigBlind, raise.min, raise.max))}>
                −
              </button>
              <input
                className="raise-slider"
                type="range"
                min={raise.min}
                max={raise.max}
                value={raiseTo}
                onChange={(e) => setAmount(Number(e.target.value))}
                aria-label="Amount slider"
              />
              <button className="step-btn" aria-label="More" disabled={raiseTo >= raise.max} onClick={() => setAmount(stepAmount(raiseTo, view.config.bigBlind, raise.min, raise.max))}>
                +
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
              <button className="close-btn" aria-label="Close raise controls" onClick={() => setRaiseOpen(false)}>
                ×{badge("Esc")}
              </button>
            </div>
          </div>
        )}
        <div className="act-row">
          <FoldButton legal={legal} pending={pending} onFold={() => onAct("FOLD")} badge={badge("F")} />
          <button className="act-btn act-call" disabled={pending} onClick={() => onAct(legal.canCheck ? "CHECK" : "CALL")}>
            <span className="act-label">{legal.canCheck ? "Check" : `Call ${formatChips(legal.callAmount)}`}</span>
            {badge(legal.canCheck ? "K" : "C")}
          </button>
          {raise ? (
            <button className={`act-btn act-raise${raiseOpen ? " armed" : ""}`} disabled={pending} aria-expanded={raiseOpen} onClick={() => (raiseOpen ? confirmRaise() : openRaise())}>
              <span className="act-label">{raiseLabel}</span>
              {badge(raiseOpen ? "Enter" : "R")}
            </button>
          ) : (
            <span className="act-slot" aria-hidden="true" />
          )}
        </div>
      </div>
    </div>
  );
}

function FoldButton({ legal, pending, onFold, badge }: { legal: LegalView; pending: boolean; onFold: () => void; badge: ReactNode }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <button
      className={`act-btn act-fold${confirm ? " confirm" : ""}`}
      disabled={pending}
      onClick={() => {
        if (legal.canCheck && !confirm) setConfirm(true);
        else onFold();
      }}
      onBlur={() => setConfirm(false)}
    >
      <span className="act-label">{confirm ? "Fold, not check?" : "Fold"}</span>
      {badge}
    </button>
  );
}

function useServerClock(serverNow: () => number, ms: number): number {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [serverNow, ms]);
  return now;
}

function Countdown({ deadline, serverNow }: { deadline: number; serverNow: () => number }) {
  const now = useServerClock(serverNow, 250);
  const secs = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className={`turn-secs${secs <= 5 ? " low" : ""}`}>{secs}s</span>;
}

/** Thin bar along the top edge of the panel. */
function PanelTimer({ deadline, totalSec, bank, serverNow }: { deadline: number; totalSec: number; bank: boolean; serverNow: () => number }) {
  const now = useServerClock(serverNow, 150);
  const total = useRef(totalSec);
  const left = Math.max(0, deadline - now);
  const frac = Math.min(1, left / (total.current * 1000));
  const cls = bank ? "bank" : left <= 10_000 ? "warn" : "";
  return (
    <div className={`panel-timer ${cls}`} aria-hidden="true">
      <div className="panel-timer-fill" style={{ transform: `scaleX(${frac})` }} />
    </div>
  );
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
