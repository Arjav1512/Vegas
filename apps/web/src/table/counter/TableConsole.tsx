// Your console (docs/design-system/components/console.md): hand panel, status, pre-actions or your-turn controls, and
// the other console states (waiting room, viewing, between hands, after the hand, sitting out). Game rules stay in the
// server and in lib/ and game/ modules; this file holds only local UI state (chosen pre-action, raise amount).
import { usePushToast } from "../toasts";
import { readHandLabel, type TableView } from "@vegas/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { anchorSeat, type Frame } from "../../game/seating";
import { boardRule, bestBadges, bestCards, consoleMode, facingLine, heroCards, heroWon, orderLine, restLine, potModel, presetLabel, bombIntro, discardProgress, heroRunHands, jackpotShare, newHighHand, seatKicker, resultText, shownByOthers, ritSummary, ritVotes, runRows, runSummary, sitOutText, toCall, toCome, turnClock } from "../../game/tableModel";
import { clampAmount } from "../../lib/amount";
import { copyText } from "../../lib/clipboard";
import { keepPreAction, preActionForKey, preActionOptions, resolvePreAction, shortcutFor, type PreAction } from "../../lib/preActions";
import { usePrefs } from "../../lib/prefs";
import { invitePath } from "../../lib/session";
import { Button, Field, IconButton, Kbd, cx } from "../../ui/controls";
import { ActionButton, Console, ConsoleFootnote, ConsoleStatus, HandPanel, PreActions, RaiseSizing, TimeBankButton, TurnActions, YouBlock, type ActionPanelProps } from "../../ui/console";
import { Avatar, VoteRing } from "../../ui/table";
import { PlayingCard, SuitGlyph } from "../../ui/cards";
import { cardLabel, rankText } from "../../lib/cards";
import { HandText } from "../../ui/HandText";
import { Icon } from "../../ui/Icon";
import type { useTableSocket } from "../useTableSocket";
import { useMotionPlan } from "../motionPlan";
import { CountingNumber } from "./CountingNumber";

type Send = ReturnType<typeof useTableSocket>["send"];
type Act = (action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number) => void;

export interface TableConsoleProps {
  readonly view: TableView;
  readonly frame: Frame;
  readonly send: Send;
  readonly pending: boolean;
  readonly now: number;
  readonly onAct: Act;
  readonly onSit: (seat: number) => void;
  readonly onAddChips: () => void;
  readonly onChat: () => void;
  readonly onSettings: () => void;
  /** Paused (S7) or reconnecting (S8): the console's content dims to .4. */
  readonly dimmed?: boolean | undefined;
  /** Dev harness and visual tests only: a pre-action already chosen when the console first renders. */
  readonly initialPreAction?: PreAction | undefined;
  /** Dev harness and visual tests only: the raise amount already picked on the first turn shown. */
  readonly initialRaise?: number | undefined;
  /** Accounts available (P3): the guest line's "Sign in" link, which moves this session to an account (RQ-7). */
  readonly onKeepSession?: (() => void) | undefined;
}

/** S1's guest line: "Playing as a guest." and, where sign-in is set up, a "Sign in" link (A1, then A4). An account's
 * seat has no guest line. */
function GuestLine({ p, phone }: { p: TableConsoleProps; phone: boolean }) {
  if (p.view.you.account) return null;
  const prefix = phone ? "Playing as a guest." : "You're playing as a guest.";
  const text = p.onKeepSession ? (
    <>
      {prefix}{" "}
      <button type="button" className="c-link" onClick={p.onKeepSession}>
        Sign in
      </button>{" "}
      to keep your history.
    </>
  ) : (
    prefix
  );
  return phone ? <p className="t-phone-foot">{text}</p> : <ConsoleFootnote>{text}</ConsoleFootnote>;
}

function nameOf(view: TableView, seat: number | null | undefined): string {
  if (seat === null || seat === undefined) return "";
  return view.seats.find((s) => s.seat === seat)?.player?.nickname ?? `Seat ${seat}`;
}

function mmss(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type PreState = ReturnType<typeof usePreAction>;
type StateProps = TableConsoleProps & { readonly hand: ReactNode; readonly pre: PreState };

export function TableConsole(props: TableConsoleProps) {
  const { view, frame } = props;
  const mode = consoleMode(view);
  // The chosen pre-action lives here so it survives the switch from waiting to your turn.
  const pre = usePreAction(view, props.initialPreAction);
  const hand = heroHand(view, frame === "phone");
  return <ConsoleContent {...props} mode={mode} hand={hand} pre={pre} />;
}

interface Columns {
  readonly left?: ReactNode;
  readonly mid?: ReactNode;
  readonly right?: ReactNode;
  /** Phone: everything, already positioned. */
  readonly phone?: ReactNode;
}

/** The console frame for one state: three columns on desktop, one positioned column on phone. */
function Shell({ p, cols, timer }: { p: TableConsoleProps; cols: Columns; timer?: { seconds: number; total: number } | null }) {
  const phone = p.frame === "phone";
  return (
    <Console phone={phone} dimmed={p.dimmed} timer={timer ?? undefined} left={cols.left} mid={cols.mid} right={cols.right}>
      {cols.phone}
    </Console>
  );
}

/** #4 Your stack counts up as your award chips land. */
function HeroStack({ seat, stack }: { readonly seat: number | null; readonly stack: number }) {
  const mp = useMotionPlan();
  const won = mp?.plan.awards.filter((a) => a.seat === seat) ?? [];
  if (!mp || won.length === 0) return <>{stack}</>;
  const amount = won.reduce((a, w) => a + w.amount, 0);
  return <CountingNumber value={String(stack)} count={{ from: stack - amount, delayMs: won[0]!.at, durationMs: won[0]!.duration, key: mp.key }} />;
}

function heroHand(view: TableView, phone: boolean, sub?: string, over?: { label: string; sub: string } | { runs: { name: string; hand: string }[] }): ReactNode {
  const { cards, folded, lifted, best } = heroCards(view);
  const stack = view.seats.find((s) => s.seat === view.you.seat)?.player?.stack ?? 0;
  if (cards.length === 0) return null;
  const label = readHandLabel(view.you.handLabel) ?? undefined;
  const boards = label && label.includes(" · Board 2") ? label.split(" · ").map((x) => x.replace(/^Board \d+: /, "")) : undefined;
  // V4: after a double-board hand, which boards you won (desktop: bold lines; phone: only those, short).
  const dbo = boards && view.hand?.result && !view.hand.secondRun ? runRows(view) : [];
  const won2 = dbo.length ? boards!.map((_, i) => Boolean(dbo.find((r) => r.board === i + 1)?.youWon)) : undefined;
  const phoneWon = won2 && phone ? boards!.map((b, i) => (won2[i] ? `B${i + 1} · ${b}` : null)).filter(Boolean).join(" · ") : "";
  const states: Record<number, "lifted" | "best"> = {};
  for (const i of lifted) states[i] = "lifted";
  for (const i of best) states[i] = "best";
  // During play, your made hand reads as ranking badges with your best five highlighted (option B, 2026-12-06).
  const live = Boolean(label && !over && !folded && view.hand && !view.hand.result && bestCards(view));
  const won = heroWon(view);
  // After a showdown: "Pair of kings" over "Ace kicker" (H1).
  const kicker = seatKicker(view, view.you.seat);
  // H9: a folded player's share of the jackpot ("Folded" / "Table share").
  const share = view.you.seat !== null && jackpotShare(view, view.you.seat).as === "table" ? "Table share" : undefined;
  return (
    <div data-testid="hero-cards" className="t-hand">
      <HandPanel phone={phone} cards={cards} stack={stack} stackNode={<HeroStack seat={view.you.seat} stack={stack} />} best={live ? bestBadges(label!) : undefined} {...(over ? over : folded && share ? { sub: share } : phoneWon ? { label: phoneWon } : boards || !label ? {} : sub !== undefined ? { label, sub } : { label, ...(kicker ? { sub: kicker } : {}) })} boards={phoneWon ? undefined : boards} boardsWon={won2} folded={folded} cardStates={states} pill={won > 0 ? { text: `+${won}`, variant: "win" } : undefined} />
    </div>
  );
}

function ConsoleContent(p: StateProps & { mode: ReturnType<typeof consoleMode> }) {
  const { view, frame, mode } = p;
  const phone = frame === "phone";
  switch (mode) {
    case "turn":
      return <TurnConsole {...p} />;
    case "pre-actions":
      return <PreActionConsole {...p} />;
    case "showdown":
      // SPEC-GAP: the moment between the hands and the result is not drawn; the waiting status with its own kicker.
      return <WaitingConsole {...p} kicker="Showdown" />;
    case "folded":
    case "all-in":
      // A runout (betting closed) also lands here: the player who covered the all-in is waiting, not all in.
      return <WaitingConsole {...p} kicker={mode === "folded" ? "Folded" : view.hand?.seats.find((h) => h.seat === view.you.seat)?.allIn ? "All in" : "Waiting"} />;
    case "after-hand":
      return <AfterHandConsole {...p} />;
    case "rit-vote":
      return <RitVoteConsole {...p} />;
    case "discard":
      return <DiscardConsole {...p} />;
    case "waiting-room":
      return <WaitingRoomConsole {...p} />;
    case "sitting-out":
      return phone ? (
        <Shell p={p} cols={{ phone: <SittingOutPhone {...p} /> }} />
      ) : (
        <Shell p={p}
          cols={{
            left: <YouBlock avatar={<Avatar player={view.you.seat} name={view.you.nickname} size={72} variant="away" />} who="You" stack={stackOf(view)} note="Sitting out" tone="warning" />,
            mid: <ConsoleStatus kicker="Away" title="You're sitting out" line={sitOutText(view.you.sitOutReason, false)} />,
            right: (
              <div className="t-col-pad t-col-pad--act">
                <ActionButton tone="strong" label="Sit back in" hint="Enter" onClick={() => void p.send({ type: "SIT_IN" })} />
                <ConsoleFootnote>You'll be dealt in from the next hand.</ConsoleFootnote>
              </div>
            ),
          }}
        />
      );
    case "busted":
      return (
        <Simple
          {...p}
          left={<YouBlock avatar={<Avatar player={view.you.seat} name={view.you.nickname} size={72} variant="you" />} who="You" stack={0} seat={`Seat ${view.you.seat}`} />}
          title="Out of chips"
          line={view.config.allowRebuys ? "Add chips to keep playing." : "The host has turned off adding chips."}
          action={
            view.config.allowRebuys ? (
              <Button size="xl" variant="primary" block onClick={p.onAddChips}>
                Buy in again
              </Button>
            ) : undefined
          }
        />
      );
    case "viewing":
      return <ViewingConsole {...p} />;
    case "full":
      return <FullConsole {...p} />;
    default:
      return <BetweenConsole {...p} />;
  }
}

function stackOf(view: TableView): number {
  return view.seats.find((s) => s.seat === view.you.seat)?.player?.stack ?? 0;
}

/** Left / title / line / one action, the shape of most quiet console states. */
function Simple(p: StateProps & { left: ReactNode; title: string; kicker?: string; line?: ReactNode; action?: ReactNode; foot?: ReactNode }) {
  if (p.frame === "phone") {
    return (
      <Shell p={p}
        cols={{
          phone: (
            <>
              <div className="t-phone-top">{p.left}</div>
              <div className="t-phone-status">
                <ConsoleStatus kicker={p.kicker} title={p.title} line={p.line} />
              </div>
              {p.action && <div className="t-phone-action">{p.action}</div>}
            </>
          ),
        }}
      />
    );
  }
  return (
    <Shell p={p}
      cols={{
        left: p.left,
        mid: <ConsoleStatus kicker={p.kicker} title={p.title} line={p.line} />,
        right: p.action ? (
          <div className="t-col-pad">
            {p.action}
            {p.foot && <ConsoleFootnote>{p.foot}</ConsoleFootnote>}
          </div>
        ) : null,
      }}
    />
  );
}

/** E6: every seat is taken. Keep watching, Open chat; a seat button replaces this when one opens. */
function FullConsole(p: TableConsoleProps) {
  const n = p.view.seats.length;
  const chat = (
    <Button size="xl" block icon="chat" onClick={p.onChat}>
      Open chat
    </Button>
  );
  if (p.frame === "phone") {
    return (
      <Shell p={p}
        cols={{
          phone: (
            <>
              <div className="t-phone-status t-phone-status--top">
                <ConsoleStatus title="This table is full" line={`All ${n} seats are taken. Keep watching, or ask in chat if anyone's leaving.`} meta={`${n} of ${n} seated`} />
              </div>
              <div className="t-phone-action t-phone-action--raised">
                {chat}
                <p className="c-footnote t-phone-footnote t-phone-footnote--below">A seat button appears when one opens up.</p>
              </div>
            </>
          ),
        }}
      />
    );
  }
  return (
    <Shell p={p}
      cols={{
        // SPEC-GAP: E6 draws a seated player's block (name, stack, seat) for the watcher; the watcher has none, so the
        // left column keeps the watching block.
        left: <YouBlock avatar={<Avatar size={72} variant="empty" />} who="Watching" />,
        mid: <ConsoleStatus kicker={`${n} of ${n} seated`} title="This table is full" line={`All ${n} seats are taken. You can keep watching, and ask in chat if anyone's leaving.`} />,
        right: (
          <div className="t-col-pad">
            {chat}
            <ConsoleFootnote>A seat button appears here when one opens up.</ConsoleFootnote>
          </div>
        ),
      }}
    />
  );
}

function SittingOutPhone(p: TableConsoleProps) {
  return (
    <>
      <div className="t-phone-top">
        <YouBlock avatar={<Avatar player={p.view.you.seat} name={p.view.you.nickname} size={48} variant="away" badge={false} />} who="You" stack={stackOf(p.view)} note="Sitting out" tone="warning" inline />
      </div>
      <div className="t-phone-status t-phone-status--away">
        <ConsoleStatus title="You're sitting out" line={sitOutText(p.view.you.sitOutReason, true)} />
      </div>
      <div className="t-phone-action">
        <p className="c-footnote t-phone-footnote">Dealt in from the next hand</p>
        <ActionButton tone="strong" phone label="Sit back in" hint="Enter" onClick={() => void p.send({ type: "SIT_IN" })} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------- waiting for others (pre-actions)

function usePreAction(view: TableView, initial?: PreAction) {
  const hand = view.hand;
  const now = { key: `${view.handNumber}:${hand?.street ?? ""}`, currentBet: hand?.currentBet ?? 0 };
  const [chosen, setChosen] = useState<{ pre: PreAction; key: string; currentBet: number } | null>(initial ? { pre: initial, ...now } : null);
  const pre = chosen ? keepPreAction(chosen.pre, chosen, now) : null;
  return { pre, setPre: (p: PreAction | null) => setChosen(p ? { pre: p, ...now } : null), clear: () => setChosen(null) };
}

function statusFor(view: TableView, now: number, phone: boolean) {
  const clock = turnClock(view, now);
  // H7: the first flop decision of a bomb pot explains the hand instead of naming who is deciding.
  const bomb = bombIntro(view);
  if (bomb) {
    const first = nameOf(view, view.turn?.seat);
    return {
      kicker: phone ? undefined : "Bomb pot",
      title: phone ? `Bomb pot · everyone's in for ${bomb.ante}` : `Everyone's in for ${bomb.ante}`,
      time: undefined,
      progress: undefined,
      line: phone
        ? `No preflop betting.${bomb.double ? " Each board wins half." : ""}`
        : `No preflop betting.${bomb.double ? " Two boards; each board wins half the pot." : ""}${first ? ` ${first === view.you.nickname ? "You act" : `${first} acts`} first.` : ""}`,
    };
  }
  const actor = nameOf(view, view.turn?.seat);
  const actorOffline = view.seats.find((x) => x.seat === view.turn?.seat)?.player?.connected === false;
  const pot = potModel(view);
  const rest = restLine(view);
  const words = rest ? "" : [facingLine(view), orderLine(view)].filter(Boolean).join(" ");
  const line = (
    <>
      {words}
      {!phone && pot && (
        <>
          {words ? " " : ""}Pot <span className="num">{pot.amount}</span>
        </>
      )}
    </>
  );
  return {
    kicker: phone ? undefined : "Waiting",
    // QA-03: say why the clock is running down when the actor's connection dropped. Between turns: what just happened.
    title: actor ? (actorOffline ? `Waiting for ${actor} (disconnected)` : `${actor} is deciding`) : rest || "Waiting",
    time: clock ? mmss(clock.seconds) : undefined,
    progress: clock ? clock.seconds / clock.total : undefined,
    line: words || (!phone && pot) ? line : undefined,
  };
}

function PreActionConsole(p: StateProps) {
  const { view, frame, now } = p;
  const phone = frame === "phone";
  const pre = p.pre;
  const owe = toCall(view);
  const options = preActionOptions(owe);
  const prefs = usePrefs();
  useEffect(() => {
    if (!prefs.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const id = preActionForKey(e.key, owe);
      if (!id) return;
      e.preventDefault();
      pre.setPre(pre.pre === id ? null : id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const status = statusFor(view, now, phone);
  const toggles = <PreActions phone={phone} options={options} selected={pre.pre} onSelect={(id) => pre.setPre(id as PreAction | null)} />;
  if (phone) {
    return (
      <Shell p={p}
        cols={{
          phone: (
            <>
              {p.hand}
              <div className="t-phone-status">
                <ConsoleStatus compact title={status.title} time={status.time} progress={status.progress} line={status.line} />
              </div>
              {toggles}
            </>
          ),
        }}
      />
    );
  }
  return <Shell p={p} cols={{ left: p.hand, mid: <ConsoleStatus {...status} />, right: toggles }} />;
}

function WaitingConsole(p: StateProps & { kicker: string }) {
  const { view, frame, now } = p;
  const phone = frame === "phone";
  const s = statusFor(view, now, phone);
  // SPEC-GAP: folded / all-in while others act is not drawn; the waiting status is shown with its own kicker.
  const status = <ConsoleStatus compact={phone} kicker={p.kicker} title={view.turn || restLine(view) ? s.title : p.kicker === "All in" ? "You're all in" : "Waiting for the hand to finish"} time={s.time} progress={s.progress} line={s.line} />;
  if (phone)
    return (
      <Shell p={p}
        cols={{
          phone: (
            <>
              {p.hand}
              <div className="t-phone-status">{status}</div>
            </>
          ),
        }}
      />
    );
  return <Shell p={p} cols={{ left: p.hand, mid: status }} />;
}

// ---------------------------------------------------------------- your turn

function TurnConsole(p: StateProps) {
  const { view, frame, pending, onAct } = p;
  const phone = frame === "phone";
  const legal = view.legal!;
  const raise = legal.raise;
  const prefs = usePrefs();
  const [amount, setAmount] = useState(p.initialRaise ?? raise?.min ?? 0);
  const [foldConfirm, setFoldConfirm] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pre = p.pre;

  // Your turn arrives: run the pre-action if it still applies, and reset the raise amount. Once per turn: React may
  // run a mount effect twice (StrictMode), and a second send would land as your action on the next street.
  const firedFor = useRef<string | null>(null);
  const firedOnce = useRef(false);
  useEffect(() => {
    const turnKey = `${view.handNumber}:${view.hand?.street}:${view.hand?.currentBet}`;
    if (firedFor.current === turnKey) return;
    firedFor.current = turnKey;
    const intent = resolvePreAction(pre.pre, legal);
    pre.clear();
    if (raise) setAmount(firedOnce.current ? raise.min : (p.initialRaise ?? raise.min));
    firedOnce.current = true;
    if (intent) onAct(intent);
    // only when a new turn arrives
  }, [view.handNumber, view.hand?.street, view.hand?.currentBet]);

  const raiseTo = raise ? clampAmount(amount, raise.min, raise.max) : 0;
  const allIn = Boolean(raise && raiseTo === legal.allInTo);
  const doRaise = () => raise && onAct(allIn ? "ALL_IN" : raise.kind, allIn ? undefined : raiseTo);
  const doFold = () => {
    if (legal.canCheck && !foldConfirm) setFoldConfirm(true);
    else onAct("FOLD");
  };

  useEffect(() => {
    if (!prefs.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (pending || e.metaKey || e.ctrlKey || e.altKey) return;
      const inRaise = e.target instanceof HTMLInputElement && rootRef.current?.contains(e.target);
      if (e.target instanceof HTMLInputElement && !inRaise) return;
      if (inRaise && e.key === "Enter") {
        e.preventDefault();
        doRaise();
        return;
      }
      if (inRaise && e.key === "Escape") {
        (e.target as HTMLElement).blur();
        if (raise) setAmount(raise.min);
        return;
      }
      if (inRaise) return;
      const cmd = shortcutFor(e.key, legal, false);
      if (!cmd) return;
      e.preventDefault();
      if (cmd === "OPEN_RAISE") rootRef.current?.querySelector<HTMLInputElement>(".c-slider__input")?.focus();
      else if (cmd === "FOLD") doFold();
      else if (cmd === "CHECK" || cmd === "CALL") onAct(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const plo = view.hand?.variant === "PLO4" || view.hand?.variant === "DBO";
  // Phone presets drop "pot" ("½", "¾": V1 phone).
  const presets = legal.presets.map((x) => ({ label: presetLabel(x.label, plo), amount: x.amount }));
  const raiseLabel = plo && raise ? `Raise to · Pot limit · Max ${raise.max}` : raise?.kind === "BET" ? "Bet" : "Raise to";
  const raiseText = !raise ? "" : allIn ? `All-in ${raiseTo}` : raise.kind === "BET" ? `Bet ${raiseTo}` : `Raise ${raiseTo}`;
  const props: ActionPanelProps = {
    phone,
    raiseLabel,
    amount: raiseTo,
    bigBlind: view.blinds.bigBlind,
    allIn,
    min: raise?.min ?? 0,
    max: raise?.max ?? 0,
    presets,
    onAmount: setAmount,
    toCall: legal.canCheck ? 0 : legal.callAmount,
    raiseText,
    canRaise: Boolean(raise),
    onFold: doFold,
    onCall: () => onAct(legal.canCheck ? "CHECK" : "CALL"),
    onRaise: doRaise,
    timeBank: undefined,
  };
  const foldLabel = foldConfirm ? "Fold, not check?" : undefined;
  const sizing = raise ? (
    <div role="group" aria-label={raise.kind === "BET" ? "Bet amount" : "Raise amount"} className="t-fill">
      <RaiseSizing {...props} />
    </div>
  ) : (
    <ConsoleStatus kicker="Your turn" title={legal.canCheck ? "Check or fold" : `Call ${legal.callAmount} or fold`} />
  );
  const actions = <TurnActions {...props} foldLabel={foldLabel} disabled={pending} />;
  const bankLeft = view.you.timeBankSec;
  const bank = bankLeft > 0 && !view.turn?.timeBank ? <TimeBankButton seconds={bankLeft} phone={phone} /> : null;
  if (phone) {
    return (
      <Shell p={p} timer={turnClock(view, p.now)}
        cols={{
          phone: (
            <div ref={rootRef} role="group" aria-label="Your action" className="t-turn">
              {p.hand}
              {sizing}
              {actions}
              {bank}
            </div>
          ),
        }}
      />
    );
  }
  return (
    <Shell p={p} timer={turnClock(view, p.now)}
      cols={{
        left: p.hand,
        mid: (
          <div ref={rootRef} className="t-fill">
            {sizing}
          </div>
        ),
        right: (
          <div role="group" aria-label="Your action" className="t-fill">
            {actions}
            {bank && <div className="t-bank">{bank}</div>}
          </div>
        ),
      }}
    />
  );
}

// ---------------------------------------------------------------- after the hand, between hands

function useCountdown(deadline: number | null, now: number): number | null {
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

function AfterHandConsole(p: StateProps) {
  const { view, frame, now, send } = p;
  const phone = frame === "phone";
  const text = resultText(view);
  const left = useCountdown(view.nextHandAt, now);
  const handNumber = view.handNumber;
  const high = phone && view.requests.length === 0 && newHighHand(view) !== null;
  // Show cards (H6) is the default answer when your cards can be shown and there is no rabbit to ask about; in the
  // rabbit state (H5) "Show cards" opens it. Muck closes it for this hand.
  const [picker, setPicker] = useState<{ hand: number; open: boolean } | null>(null);
  const mine = view.hand?.seats.find((s) => s.seat === view.you.seat);
  const hidden = (mine?.cards ?? []).filter((c) => !mine?.shownCards.includes(c));
  const rabbitState = view.you.canRabbit || Boolean(view.hand?.rabbit);
  const canShow = view.you.canShow && hidden.length > 0;
  const chosen = picker?.hand === handNumber ? picker.open : null;
  // Opens by itself only when everyone folded (H6); after a showdown the result stays and "Show cards" opens it.
  const showPicker = canShow && (chosen ?? (!rabbitState && view.hand?.result?.endedBy === "FOLD"));
  const show = (cards: string[]) => {
    if (cards.length) void send({ type: "SHOW_CARDS", handNumber, cards });
  };
  // H4: hand run twice: your hand per run (desktop), or "Ran it twice / You split the pot" and a row per run (phone).
  const runs = view.hand?.result && view.hand.result.runs > 1 && view.hand.boards.length === 1 ? runRows(view) : [];
  // V4 phone: a row per board ("B1 Maya · Flush, ace high 180").
  const boardRows = view.hand?.result && view.hand.result.runs === 1 && view.hand.boards.length > 1 && phone ? runRows(view) : [];
  const label = readHandLabel(view.you.handLabel) ?? "";
  const hand = runs.length
    ? heroHand(view, phone, undefined, phone ? { label: "Ran it twice", sub: runSummary(view) } : { runs: heroRunHands(view) })
    : showPicker && phone && label && view.hand?.result?.endedBy === "FOLD"
      ? heroHand(view, phone, undefined, { label, sub: "Uncontested" })
      : p.hand;
  const meSeat = view.seats.find((s) => s.seat === view.you.seat)?.player;
  const sitOut = meSeat ? (
    <Button size="l" block onClick={() => void send({ type: meSeat.status === "SITTING_OUT" ? "SIT_IN" : "SIT_OUT" })}>
      {meSeat.status === "SITTING_OUT" ? "Deal me in next hand" : "Sit out next hand"}
    </Button>
  ) : null;
  const time = left !== null ? <span className="t-next__time num">{mmss(left)}</span> : null;
  const next = time ? (
    // One style everywhere (Taste finding 8): the label left, the time right, on one row under the buttons.
    <div className="t-next">
      <span className="c-status__kicker">Next hand</span>
      {time}
    </div>
  ) : null;

  // ---- H6: show your cards?
  if (showPicker) {
    const others = shownByOthers(view);
    const won = heroWon(view);
    const title = "Show your cards?";
    const line = phone ? ["Hidden unless you show.", others].filter(Boolean).join(" ") : [view.hand?.result?.endedBy === "FOLD" ? "Everyone folded, so your cards stay hidden unless you show." : "Your cards stay hidden unless you show.", others].filter(Boolean).join(" ");
    const muck = (
      <Button variant="ghost" block className="t-muck" onClick={() => setPicker({ hand: handNumber, open: false })}>
        Muck ·{left !== null && <span className="num">{mmss(left)}</span>}
      </Button>
    );
    // SPEC-GAP: three or four cards (PLO) are not drawn: one button per card, then "Show all".
    const group = (
      <div role="group" aria-label="Show cards" className={cx("t-show", phone && "t-show--phone", hidden.length > 2 && "t-show--many")}>
        {hidden.map((c) => (
          // "A♥" on both layouts (owner, 2026-12-08): "Show A♥" overflows the phone row at 390 px. The accessible name keeps "Show".
          <Button key={c} size="l" aria-label={`Show ${cardLabel(c)}`} onClick={() => show([c])}>
            {rankText(c)} <SuitGlyph suit={c[1]!} className={`t-show__suit t-show__suit--${c[1]}`} />
          </Button>
        ))}
        {hidden.length > 1 && (
          <Button variant="primary" size={phone ? "l" : "xl"} className="t-show__all" onClick={() => show(hidden)}>
            {hidden.length === 2 ? "Show both" : "Show all"}
          </Button>
        )}
      </div>
    );
    if (phone) {
      return (
        <Shell
          p={p}
          cols={{
            phone: (
              <>
                {hand}
                <div className="t-phone-status t-phone-status--result" data-testid="result">
                  <ConsoleStatus compact title={title} line={line} />
                </div>
                <div className="t-phone-show">
                  {group}
                  {muck}
                </div>
              </>
            ),
          }}
        />
      );
    }
    return (
      <Shell
        p={p}
        cols={{
          left: hand,
          mid: (
            <div data-testid="result" className="t-fill">
              <ConsoleStatus kicker={won > 0 ? `You win ${won}` : text?.title} title={title} line={line} />
            </div>
          ),
          right: (
            <div className="t-col-pad t-after">
              {group}
              {muck}
            </div>
          ),
        }}
      />
    );
  }

  // ---- H5: rabbit hunt (asked or shown) and Show cards; or plain H1 / H2 / H4: Next hand and Sit out.
  const rabbit = rabbitState ? (
    view.you.canRabbit ? (
      // SPEC-GAP: the enabled state before anyone asks is not drawn: same button, "Rabbit hunt".
      <Button size="l" block icon="eye" onClick={() => void send({ type: "RABBIT_HUNT", handNumber })}>
        Rabbit hunt
      </Button>
    ) : (
      <Button size="l" block icon="check" disabled>
        Rabbit shown
      </Button>
    )
  ) : null;
  const showBtn = canShow ? (
    <Button size="l" block icon="eye" onClick={() => setPicker({ hand: handNumber, open: true })}>
      Show cards
    </Button>
  ) : null;
  const status = (
    <div data-testid="result" className={phone ? undefined : "t-fill"}>
      <ConsoleStatus compact={phone} kicker={phone ? undefined : text?.kicker} title={text?.title ?? "Hand over"} line={(phone ? text?.line : (text?.longLine ?? text?.line)) || undefined} />
    </div>
  );
  if (phone) {
    return (
      <Shell
        p={p}
        cols={{
          phone: runs.length || boardRows.length ? (
            <>
              {hand}
              <ul className="t-runs" data-testid="result" aria-label={runs.length ? "Result by run" : "Result by board"}>
                {(runs.length ? runs : boardRows).map((r) => (
                  <li key={r.tag} className="t-runs__row">
                    <span className="t-runs__tag">{r.tag}</span>
                    <span className="t-runs__who">
                      <strong>{r.who}</strong>
                      {r.hand && <> · <HandText text={r.hand} /></>}
                    </span>
                    <span className="t-runs__amount num">{r.amount}</span>
                  </li>
                ))}
              </ul>
              {/* SPEC-GAP: not in V4; the result line's sentence (desktop), under the rows on a phone with room. */}
              {boardRows.length > 0 && boardRule(view) && <p className="t-runs__note">{boardRule(view)}</p>}
              <div className="t-phone-after t-phone-after--runs">
                {sitOut}
                {next}
              </div>
            </>
          ) : rabbitState ? (
            <>
              {hand}
              <div className="t-phone-status t-phone-status--result">{status}</div>
              <div className="t-phone-rabbit">
                <div className="t-phone-rabbit__row">
                  {rabbit}
                  {showBtn}
                </div>
                {next}
              </div>
            </>
          ) : (
            <>
              {hand}
              {/* H10 phone: the high-hand notice covers the console bottom, so the result moves up and Sit out gives way. */}
              <div className={cx("t-phone-status t-phone-status--result", high && "t-phone-status--high")}>{status}</div>
              <div className={cx("t-phone-after", high && "t-phone-after--high")}>
                {showBtn}
                {!high && sitOut}
                {next}
              </div>
            </>
          ),
        }}
      />
    );
  }
  return (
    <Shell
      p={p}
      cols={{
        left: hand,
        mid: status,
        right: rabbitState ? (
          <div className="t-col-pad t-after t-after--rabbit">
            {rabbit}
            {showBtn}
            {next}
          </div>
        ) : (
          // SPEC-GAP: "Show cards" after a showdown (cards mucked) is not drawn; the H5 button sits above Sit out.
          <div className="t-col-pad t-after">
            {showBtn}
            {sitOut}
            {next}
          </div>
        ),
      }}
    />
  );
}

// ---------------------------------------------------------------- run it twice vote (H3)

function RitVoteConsole(p: StateProps) {
  const { view, frame, now, send } = p;
  const phone = frame === "phone";
  const rit = view.rit!;
  const rows = ritVotes(view);
  const mine = rows.find((r) => r.you);
  const canVote = view.you.ritPending;
  const seconds = Math.max(0, (rit.deadline - now) / 1000);
  const prefs = usePrefs();
  const vote = (v: boolean) => {
    if (canVote) void send({ type: "RIT_VOTE", handNumber: view.handNumber, vote: v });
  };
  // Keys 2 (twice) and 1 (once), as drawn on the buttons.
  useEffect(() => {
    if (!prefs.shortcuts || !canVote) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "2" || e.key === "1") {
        e.preventDefault();
        void send({ type: "RIT_VOTE", handNumber: view.handNumber, vote: e.key === "2" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const come = toCome(view);
  const allIn = handSeatOf(view)?.allIn ?? false;
  const hand = heroHand(view, phone, allIn ? (phone && come ? `All in · ${come.toLowerCase()}` : "All in") : undefined);
  const rule = rows.length > 2 ? "Everyone must agree." : "Both must agree.";
  const ring = <VoteRing seconds={seconds} total={10} />;
  // SPEC-GAP: after you vote (or if you are not in the pot) the buttons are not drawn: they stay, disabled, with your
  // vote in the list; players not in the pot get no buttons.
  const buttons = mine ? (
    <div role="group" aria-label="Run it twice vote" className={phone ? "t-rit-buttons t-rit-buttons--phone" : "t-rit-buttons"}>
      {phone ? (
        <>
          <ActionButton tone="accent" label="Run it once" hint="1" phone onClick={() => vote(false)} disabled={!canVote} />
          <ActionButton tone="strong" label="Run it twice" hint="2" phone onClick={() => vote(true)} disabled={!canVote} />
        </>
      ) : (
        <>
          <ActionButton tone="strong" label="Run it twice" hint="2" onClick={() => vote(true)} disabled={!canVote} />
          <ActionButton tone="accent" label="Run it once" hint="1" onClick={() => vote(false)} disabled={!canVote} />
        </>
      )}
    </div>
  ) : null;
  if (phone) {
    const someTwice = rows.some((r) => !r.you && r.vote === true);
    return (
      <Shell
        p={p}
        cols={{
          phone: (
            <>
              {p.hand && hand}
              <div className="t-rit t-rit--phone">
                <div className="t-rit__head">
                  <span className="c-status__title">Run it twice?</span>
                  {ring}
                </div>
                <p className="t-rit__summary">
                  {someTwice && <Icon name="check" size={14} className="t-rit__check" />}
                  {ritSummary(view)}
                </p>
              </div>
              {buttons}
              <p className="t-rit__foot">No answer in 10 seconds counts as once.</p>
            </>
          ),
        }}
      />
    );
  }
  return (
    <Shell
      p={p}
      cols={{
        left: hand,
        mid: (
          <div className="t-rit t-fill">
            <span className="c-status__kicker">{come ? `All in · ${come.toLowerCase()}` : "All in"}</span>
            <div className="t-rit__head">
              <span className="c-status__title">Run it twice?</span>
              {ring}
            </div>
            <ul className="t-rit__votes" aria-label="Votes">
              {rows.map((r) => (
                <li key={r.seat} className="t-rit__vote">
                  <span>{r.name}</span>
                  {r.vote === true ? (
                    <span className="t-rit__twice">
                      <Icon name="check" size={14} /> Twice
                    </span>
                  ) : (
                    <span className="t-rit__status">{r.vote === false ? "Once" : "Deciding"}</span>
                  )}
                </li>
              ))}
            </ul>
            <p className="t-rit__note">{rule} No answer in 10 seconds counts as once.</p>
          </div>
        ),
        right: <div className="t-col-pad">{buttons}</div>,
      }}
    />
  );
}

// ---------------------------------------------------------------- Pineapple discard (V3)

function DiscardConsole(p: StateProps) {
  const { view, frame, now, send } = p;
  const phone = frame === "phone";
  const d = view.discard!;
  const mine = handSeatOf(view);
  const cards = mine?.cards ?? [];
  // The third card is the one discarded when time runs out, so it starts picked; tap or 1-3 picks another.
  const [pick, setPick] = useState<{ hand: number; card: string } | null>(null);
  const picked = pick?.hand === view.handNumber ? pick.card : (cards[2] ?? null);
  const pending = view.you.discardPending;
  const prefs = usePrefs();
  const discard = () => {
    if (pending && picked) void send({ type: "DISCARD", handNumber: view.handNumber, card: picked });
  };
  useEffect(() => {
    if (!prefs.shortcuts || !pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const i = ["1", "2", "3"].indexOf(e.key);
      if (i >= 0 && cards[i]) {
        e.preventDefault();
        setPick({ hand: view.handNumber, card: cards[i]! });
      } else if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        discard();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const total = view.config.actionTimeoutSec;
  const seconds = Math.max(0, (d.deadline - now) / 1000);
  const prog = discardProgress(view);
  const done = prog ? (
    <>
      {" "}
      <strong className="t-strong">
        {prog.done} of {prog.total} done.
      </strong>
    </>
  ) : null;
  const stack = stackOf(view);
  const pickCards = (
    <div role="group" aria-label="Pick a card to discard" className={cx("t-discard__cards", phone && "t-discard__cards--phone")}>
      {cards.map((c, i) => (
        <button
          key={c}
          type="button"
          className="t-discard__pick"
          aria-pressed={pending ? picked === c : undefined}
          aria-keyshortcuts={String(i + 1)}
          disabled={!pending}
          onClick={() => setPick({ hand: view.handNumber, card: c })}
        >
          <PlayingCard card={c} size={phone ? "you-phone" : "you-desktop"} state={pending && picked === c ? "discard" : undefined} />
        </button>
      ))}
    </div>
  );
  const label = picked ? (
    <>
      Discard {rankText(picked)}
      <SuitGlyph suit={picked[1]!} className={`t-show__suit t-show__suit--${picked[1]}`} />
    </>
  ) : (
    "Discard"
  );
  // SPEC-GAP: after you discard and others are still choosing is not drawn: the button is replaced by the status.
  const button = pending ? (
    <ActionButton tone="strong" phone={phone} label={<span className="t-discard__label">{label}</span>} hint="D" onClick={discard} disabled={!picked} ariaLabel={picked ? `Discard ${rankText(picked)}, ${cardLabel(picked).toLowerCase()}` : "Discard"} className="t-discard__go" />
  ) : null;
  const title = pending ? "Discard one card" : "Waiting for the others to discard";
  if (phone) {
    return (
      <Shell
        p={p}
        cols={{
          phone: (
            <>
              <div className="t-discard t-discard--phone">
                {pickCards}
                <div className="t-discard__info">
                  <span className="c-hand__stack num" data-testid="hero-stack">
                    {stack}
                  </span>
                  <span className="c-hand__sub">Keep two</span>
                </div>
              </div>
              <div className="t-phone-status t-phone-status--discard">
                <ConsoleStatus compact title={title} time={mmss(seconds)} progress={seconds / total} line={<>If time runs out, your third card is discarded.{done}</>} />
              </div>
              {button && <div className="t-phone-discard">{button}</div>}
            </>
          ),
        }}
      />
    );
  }
  return (
    <Shell
      p={p}
      cols={{
        left: <div className="t-discard">{pickCards}</div>,
        mid: (
          <ConsoleStatus
            kicker="Pineapple · before the flop"
            title={title}
            time={mmss(seconds)}
            progress={seconds / total}
            line={
              <>
                Everyone discards at once, on the table&apos;s action timer ({total}s). If time runs out, your third card is discarded.{done}
              </>
            }
          />
        ),
        right: (
          <div className="t-col-pad t-col-pad--act">
            {button}
            {pending && (
              <ConsoleFootnote>
                Keys <Kbd decorative>1</Kbd>
                <Kbd decorative>2</Kbd>
                <Kbd decorative>3</Kbd> pick a card. You keep the other two.
              </ConsoleFootnote>
            )}
          </div>
        ),
      }}
    />
  );
}

function handSeatOf(view: TableView) {
  return view.hand?.seats.find((s) => s.seat === view.you.seat);
}

function BetweenConsole(p: StateProps) {
  const { view, now } = p;
  const left = useCountdown(view.nextHandAt, now);
  const waiting = view.started && !view.paused && !view.ended && view.status === "WAITING" && !view.nextHandAt;
  const pendingChips = view.you.pendingChips > 0 ? `+${view.you.pendingChips} chips are added before the next hand.` : undefined;
  return (
    <Simple
      {...p}
      left={<YouBlock avatar={<Avatar player={view.you.seat} name={view.you.nickname} size={p.frame === "phone" ? 48 : 72} variant="you" />} who="You" stack={stackOf(view)} seat={`Seat ${view.you.seat}`} />}
      kicker="Between hands"
      title={left !== null ? `Next hand in ${mmss(left)}` : waiting ? "Waiting for more players with chips" : view.paused ? "Game paused" : "Waiting"}
      line={pendingChips}
    />
  );
}

// ---------------------------------------------------------------- waiting room (S4, S5) and viewing (S1)

/** S4 / S5: the invite link with Copy (icon-only on phone). */
function InviteLink({ view, phone }: { view: TableView; phone: boolean }) {
  const [copied, setCopied] = useState(false);
  const toast = usePushToast();
  const invite = invitePath(view.tableId);
  if (!invite) return null;
  const link = location.origin + invite;
  const copy = () =>
    void copyText(link).then((ok) => {
      setCopied(ok);
      if (ok) toast({ kind: "success", text: "Invite link copied" });
    });
  return (
    <Field
      label="Invite link"
      hideLabel
      className="t-invite"
      icon="link"
      mono
      readOnly
      value={link.replace(/^https?:\/\//, "")}
      trailing={
        phone ? (
          <IconButton icon={copied ? "check" : "copy"} label={copied ? "Link copied" : "Copy invite link"} className="t-copy-ib" onClick={copy} />
        ) : (
          <Button icon={copied ? "check" : "copy"} onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </Button>
        )
      }
    />
  );
}

function WaitingRoomConsole(p: StateProps) {
  const { view, frame, send } = p;
  const phone = frame === "phone";
  const seated = view.seats.filter((s) => s.player).length;
  const host = view.seats.find((s) => s.player?.isHost)?.player?.nickname;
  const role = view.you.canManage ? `You · ${view.you.isHost ? "host" : "co-host"}` : "You";
  const you = <YouBlock avatar={<Avatar player={view.you.seat} name={view.you.nickname} size={phone ? 48 : 72} variant="you" />} who={role} stack={stackOf(view)} seat={phone ? undefined : `Seat ${view.you.seat}`} />;
  const foot = `${seated} seated · needs 2 to start`;
  if (view.you.canManage) {
    const start = (
      <Button size={phone ? "hero64" : "hero96"} variant="primary" block disabled={!view.canStart} onClick={() => void send({ type: "START" })} className="t-start">
        <span className="t-row-center">
          <Icon name="play" size={18} />
          Start game
        </span>
      </Button>
    );
    const extra = (
      <div className="t-two">
        <Button size={phone ? "l" : "l"} icon="shuffle" disabled={!view.canShuffle} onClick={() => void send({ type: "SHUFFLE_SEATS" })} className={phone ? "t-btn-48" : undefined}>
          Shuffle seats
        </Button>
        <Button size="l" icon="settings" onClick={p.onSettings} className={phone ? "t-btn-48" : undefined}>
          Settings
        </Button>
      </div>
    );
    if (phone)
      return (
        <Shell
          p={p}
          cols={{
            phone: (
              <div className="t-phone-stack">
                {you}
                <InviteLink view={view} phone />
                {start}
                {extra}
                <p className="t-phone-foot t-phone-foot--tight">{foot}</p>
              </div>
            ),
          }}
        />
      );
    return (
      <Shell
        p={p}
        cols={{
          left: you,
          mid: (
            <div className="c-status t-mid">
              <span className="c-status__title">Invite your table</span>
              <InviteLink view={view} phone={false} />
              <span className="c-status__line">Anyone with the link can watch and request a seat. You approve each one.</span>
            </div>
          ),
          right: (
            <div className="t-col-pad t-gap8">
              {start}
              {extra}
              <ConsoleFootnote>{foot}</ConsoleFootnote>
            </div>
          ),
        }}
      />
    );
  }
  const buttons = (
    <>
      <Button size="l" block onClick={p.onAddChips} className={phone ? "t-btn-48" : undefined}>
        Change buy-in
      </Button>
      <Button size="l" variant="ghost" block icon="door" onClick={() => void send({ type: "LEAVE_SEAT" })} className={phone ? "t-btn-48" : undefined}>
        Stand up
      </Button>
    </>
  );
  if (phone)
    return (
      <Shell
        p={p}
        cols={{
          phone: (
            <div className="t-phone-stack">
              {you}
              <InviteLink view={view} phone />
              <p className="t-phone-text">{host ? `${host}, the host, will start the game.` : "The host will start the game."} You'll be dealt in automatically.</p>
              <div className="t-two">{buttons}</div>
            </div>
          ),
        }}
      />
    );
  return (
    <Shell
      p={p}
      cols={{
        left: you,
        mid: (
          <div className="c-status t-mid">
            <span className="c-status__title">{host ? `Waiting for ${host} to start` : "Waiting for the host to start"}</span>
            <span className="c-status__line t-line-tight">Bring someone along:</span>
            <InviteLink view={view} phone={false} />
          </div>
        ),
        right: <div className="t-col-pad t-gap8">{buttons}</div>,
      }}
    />
  );
}

function ViewingConsole(p: StateProps) {
  const { view, send, frame } = p;
  const phone = frame === "phone";
  const anchor = anchorSeat(view);
  const seated = view.seats.filter((s) => s.player).length;
  if (view.you.request) {
    return (
      <Simple
        {...p}
        left={<YouBlock avatar={<Avatar player={view.you.seat} name={view.you.nickname} size={phone ? 48 : 72} variant="pending" />} who={`Seat ${view.you.request.seat}`} note="Requested" tone="accent" />}
        title="Waiting for the host"
        line={`You asked for seat ${view.you.request.seat} with ${view.you.request.stack}. The host approves every seat.`}
        action={
          <Button size="l" block onClick={() => void send({ type: "CANCEL_SEAT_REQUEST" })}>
            Cancel request
          </Button>
        }
      />
    );
  }
  // S1: the open seat the console stands for, how to join, and the seat count with the minimum buy-in (RQ-80).
  const meta = `${seated} of ${view.config.maxSeats} seated · min ${view.config.minBuyIn}`;
  const sit = (
    <Button size="xl" variant="primary" block onClick={() => p.onSit(anchor)}>
      Sit in seat {anchor}
    </Button>
  );
  // The guest line carries the "Sign in" link where accounts are set up (GuestLine).
  if (phone) {
    return (
      <Shell
        p={p}
        cols={{
          phone: (
            <>
              <div className="t-phone-intro">
                <ConsoleStatus compact title="You're watching" body="Tap an open seat to join. The host approves every seat." meta={meta} />
              </div>
              <div className="t-phone-cta">
                {sit}
                <GuestLine p={p} phone />
              </div>
            </>
          ),
        }}
      />
    );
  }
  return (
    <Shell
      p={p}
      cols={{
        left: <YouBlock avatar={<Avatar size={72} variant="empty" />} who={`Seat ${anchor}`} note="Open" tone="accent" />,
        mid: <ConsoleStatus title="You're watching" body="Pick an open seat to join. The host approves every seat. Hole cards stay hidden until you're dealt in." meta={meta} />,
        right: (
          <div className="t-col-pad">
            {sit}
            <GuestLine p={p} phone={false} />
          </div>
        ),
      }}
    />
  );
}
