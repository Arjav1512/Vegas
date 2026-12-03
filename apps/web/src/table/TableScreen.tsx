import type { TableView } from "@vegas/protocol";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { planCues, winningCards, type Plan } from "../lib/cuePlan";
import { speedFactor, usePrefs } from "../lib/prefs";
import { play } from "../lib/sound";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import { orientationFor, seatPositions, type Point } from "../lib/layout";
import { navigate } from "../lib/router";
import { buyInError } from "../lib/validate";
import { ActionArea } from "./ActionArea";
import { Bets, Center } from "./Center";
import { CenterCard } from "./CenterCard";
import { LeftRail, TopRight } from "./Rail";
import { HostRequestModal, RequestPending, SeatPopover } from "./SeatRequest";
import { FlightLayer, ReactionLayer } from "./Effects";
import { ReactionTray } from "./ReactionTray";
import { Seat } from "./Seat";
import { LedgerPanel } from "./LedgerPanel";
import { SettingsWindow } from "./SettingsWindow";
import { ChatPanel } from "./ChatPanel";
import { LiveLogBanner, LiveLogPanel } from "./LiveLog";
import { unreadCount } from "../game/feed";
import { DiscardPrompt, PostHandActions, RitPrompt } from "./HomeRules";
import { useTableSocket } from "./useTableSocket";

function useOrientation() {
  const [o, setO] = useState(() => orientationFor(window.innerWidth, window.innerHeight));
  useEffect(() => {
    const on = () => setO(orientationFor(window.innerWidth, window.innerHeight));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return o;
}

export function TableScreen({ tableId, guestToken }: { tableId: string; guestToken: string }) {
  const { view, status, notice, clearNotice, send, pending, serverNow, reactions, react, ledger, chat, log } = useTableSocket(tableId, guestToken);
  const [seenChat, setSeenChat] = useState<string | null>(null);
  const orientation = useOrientation();
  const prefs = usePrefs();
  const [panel, setPanel] = useState<Panel | null>(null);
  const positions = useMemo(() => (view ? seatPositions(view.config.maxSeats, view.you.seat, orientation) : new Map<number, Point>()), [view?.config.maxSeats, view?.you.seat, orientation]);
  const { plan, planKey } = usePlan(view, positions, speedFactor(prefs.animation), orientation);
  const [sitSeat, setSitSeat] = useState<number | null>(null);
  const [chipsOpen, setChipsOpen] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3500);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (status === "removed") {
    return (
      <main className="page">
        <div className="panel">
          <h1>You were removed from this table</h1>
          <p>The host removed you. Your chips were cashed out in the ledger.</p>
          <button className="btn btn-primary" onClick={() => navigate("/")}>
            Back to start
          </button>
        </div>
      </main>
    );
  }
  if (status === "denied") {
    return (
      <main className="page">
        <div className="panel">
          <h1>Not seated here</h1>
          <p>This tab isn't seated at this table. Open the invite link to join.</p>
          <button className="btn btn-primary" onClick={() => navigate("/")}>
            Back to start
          </button>
        </div>
      </main>
    );
  }
  if (!view) return <main className="page"><p className="loading">Connecting to the table…</p></main>;

  const act = (action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number) =>
    void send(amount === undefined ? { type: "ACTION", handNumber: view.handNumber, action } : { type: "ACTION", handNumber: view.handNumber, action, amount });
  const cls = ["table-screen", orientation, prefs.fourColour && "four-colour", prefs.largerCards && "larger-cards", prefs.largeIndex && "large-index", `motion-${prefs.animation}`, view.you.seat !== null && "seated", view.legal && "has-actions", heroLive(view) && "action-open"];
  return (
    <div className={cls.filter(Boolean).join(" ")}>
      <header className="topbar">
        <LeftRail view={view} send={send} onOpen={setPanel} onAddChips={() => setChipsOpen(true)} unread={panel === "chat" ? 0 : unreadCount(chat, seenChat, view.you.alias)} />
        <TopRight view={view} send={send} />
      </header>
      {view.config.liveLog && panel !== "log" && <LiveLogBanner onOpen={() => setPanel("log")} />}
      {status === "reconnecting" && (
        <div className="banner" role="status">
          Reconnecting… your seat is kept.
        </div>
      )}
      <TableArea view={view} orientation={orientation} positions={positions} plan={plan} planKey={planKey} serverNow={serverNow} onSit={setSitSeat} reactions={reactions}>
        <ReactionTray onReact={react} disabled={view.you.seat === null} />
      </TableArea>
      <CenterOverlay view={view} send={send} onLedger={() => setPanel("ledger")} />
      <Announcer view={view} />
      <BottomArea view={view} pending={pending} send={send} onAddChips={() => setChipsOpen(true)} />
      <ActionArea view={view} pending={pending} onAct={act} serverNow={serverNow} />
      {view.rit && <RitPrompt view={view} send={send} serverNow={serverNow} />}
      {view.discard && view.you.seat !== null && <DiscardPrompt key={view.handNumber} view={view} send={send} serverNow={serverNow} />}
      {sitSeat !== null && <SeatPopover view={view} seat={sitSeat} onClose={() => setSitSeat(null)} send={send} />}
      {view.you.canManage && <HostRequestModal view={view} send={send} />}
      {(panel === "players" || panel === "game" || panel === "prefs") && <SettingsWindow view={view} send={send} tab={panel} onTab={setPanel} onClose={() => setPanel(null)} />}
      {panel === "chat" && (
        <ChatPanel
          view={view}
          messages={chat}
          send={send}
          onClose={() => {
            setSeenChat(chat.at(-1)?.id ?? null);
            setPanel(null);
          }}
        />
      )}
      {panel === "log" && <LiveLogPanel lines={log} onClose={() => setPanel(null)} />}
      {panel === "ledger" && <LedgerPanel ledger={ledger} tableName={view.name} onClose={() => setPanel(null)} />}
      {chipsOpen && <BuyInDialog view={view} onClose={() => setChipsOpen(false)} send={send} />}
      {notice && (
        <div className="toast" role="alert" onClick={clearNotice}>
          {notice}
        </div>
      )}
    </div>
  );
}

/** The hero holds live cards in a betting round, so the action area (actions or pre-actions) is showing. */
function heroLive(view: TableView): boolean {
  if (view.legal) return true;
  const mine = view.hand?.status === "BETTING" ? view.hand.seats.find((s) => s.seat === view.you.seat) : undefined;
  return Boolean(mine && !mine.folded && !mine.allIn);
}

/** Ready / waiting / paused / ended card over the middle of the felt. */
function CenterOverlay({ view, send, onLedger }: { view: TableView; send: Send; onLedger: () => void }) {
  const showing = view.ended || (view.paused && view.status !== "RUNNING") || !view.started;
  if (!showing) return null;
  return (
    <div className="center-overlay">
      <CenterCard view={view} send={send} onLedger={onLedger} />
    </div>
  );
}

type Send = ReturnType<typeof useTableSocket>["send"];
/** Panels opened from the Menu. */
export type Panel = "ledger" | "chat" | "log" | "players" | "game" | "prefs";

/** Computes the animation plan for each new snapshot, plays its sounds, and the "your turn" chime. */
function usePlan(view: TableView | null, positions: ReadonlyMap<number, { x: number; y: number }>, speed: number, orientation: "landscape" | "portrait"): { plan: Plan | null; planKey: number } {
  const prev = useRef<TableView | null>(null);
  const [state, setState] = useState<{ plan: Plan | null; planKey: number }>({ plan: null, planKey: 0 });
  useEffect(() => {
    if (!view) return;
    const before = prev.current;
    prev.current = view;
    if (view.cues.length === 0 && before) {
      if (!before.legal && view.legal) play("yourTurn");
      return;
    }
    // A hidden tab (another app or browser tab in front) gets no animations or sounds: when the player comes
    // back they see the current state at once instead of a backlog of queued motion.
    const hidden = document.visibilityState === "hidden";
    const plan = planCues(before, view, positions, hidden ? 0 : speed, orientation);
    if (!hidden) for (const s of plan.sounds) play(s.name, s.at);
    if (view.legal && !before?.legal) play("yourTurn", plan.total);
    setState((st) => ({ plan, planKey: st.planKey + 1 }));
    // positions and speed are read when a snapshot arrives; changing them does not re-trigger a plan.
  }, [view]);
  return state;
}

/**
 * Scales the table so the oval and every seat, card, plate, bet and badge fit inside the box at any window size.
 * Measures the natural (unscaled) extent of those elements around the table centre on every render and resize;
 * only ever shrinks (scale ≤ 1). Transforms do not affect layout, so measuring is stable.
 */
function useFitScale(box: RefObject<HTMLDivElement | null>, table: RefObject<HTMLDivElement | null>) {
  const [fit, setFit] = useState({ s: 1, x: 0, y: 0 });
  const current = useRef(fit);
  const measure = useCallback(() => {
    const b = box.current;
    const t = table.current;
    if (!b || !t || b.clientWidth === 0 || b.clientHeight === 0) return;
    const s = current.current.s;
    const tr = t.getBoundingClientRect();
    const cx = tr.left + tr.width / 2;
    const cy = tr.top + tr.height / 2;
    let left = -tr.width / 2 / s;
    let right = tr.width / 2 / s;
    let top = -tr.height / 2 / s;
    let bottom = tr.height / 2 / s;
    for (const el of t.querySelectorAll(".seat, .bet, .dealer")) {
      const r = el.getBoundingClientRect();
      left = Math.min(left, (r.left - cx) / s);
      right = Math.max(right, (r.right - cx) / s);
      top = Math.min(top, (r.top - cy) / s);
      bottom = Math.max(bottom, (r.bottom - cy) / s);
    }
    const ns = Math.min(1, b.clientWidth / (right - left), b.clientHeight / (bottom - top));
    const next = { s: ns, x: (-(left + right) / 2) * ns, y: (-(top + bottom) / 2) * ns };
    const c = current.current;
    if (Math.abs(next.s - c.s) > 0.002 || Math.abs(next.x - c.x) > 0.5 || Math.abs(next.y - c.y) > 0.5) {
      current.current = next;
      setFit(next);
    }
  }, [box, table]);
  useLayoutEffect(measure);
  useEffect(() => {
    const ro = new ResizeObserver(() => measure());
    if (box.current) ro.observe(box.current);
    if (table.current) ro.observe(table.current);
    return () => ro.disconnect();
  }, [measure]);
  return fit;
}

function TableArea({
  view,
  orientation,
  positions,
  plan,
  planKey,
  serverNow,
  onSit,
  reactions,
  children,
}: {
  view: TableView;
  orientation: "landscape" | "portrait";
  positions: ReadonlyMap<number, { x: number; y: number }>;
  plan: Plan | null;
  planKey: number;
  serverNow: () => number;
  onSit: (seat: number) => void;
  reactions: Parameters<typeof ReactionLayer>[0]["reactions"];
  children: ReactNode;
}) {
  const hero = view.you.seat !== null && view.turn?.seat === view.you.seat;
  const canPick = view.you.seat === null && view.you.request === null && !view.ended;
  const win = useMemo(() => winningCards(view), [view]);
  const winDelay = plan?.winnerAt ?? 0;
  const boxRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const fit = useFitScale(boxRef, tableRef);
  return (
    <div className="table-area">
      <div className="table-fit-box" ref={boxRef}>
      <div className="table-fit" style={{ transform: `translate(-50%, -50%) translate(${fit.x}px, ${fit.y}px) scale(${fit.s})` }}>
      <div ref={tableRef} className={`table ${orientation}${hero ? " hero-turn" : ""}`}>
        <div className="rail" />
        <div className="felt">
          <div className="betting-line" />
          <div className="wordmark" aria-hidden="true">
            VEGAS
          </div>
        </div>
        <Center view={view} boardDelays={plan?.boardDelays ?? {}} winningCards={win.cards} winDelay={winDelay} />
        <Bets view={view} positions={positions} orientation={orientation} />
        {view.seats.map((slot) => (
          <Seat
            key={slot.seat}
            slot={slot}
            pos={positions.get(slot.seat)!}
            view={view}
            isHero={slot.seat === view.you.seat}
            serverNow={serverNow}
            onSit={canPick ? onSit : null}
            fx={{
              cardDelay: plan?.seatCardDelays[slot.seat],
              justFolded: plan?.folds.includes(slot.seat) ?? false,
              winner: win.winners.has(slot.seat),
              loser: win.losers.has(slot.seat),
              winDelay,
              winningCards: win.cards,
            }}
          />
        ))}
        {plan && <FlightLayer planKey={planKey} flights={plan.flights} labels={plan.labels} />}
        <ReactionLayer reactions={reactions} positions={positions} />
      </div>
      </div>
      </div>
      {children}
    </div>
  );
}

function BottomArea({ view, pending, send, onAddChips }: { view: TableView; pending: boolean; send: Send; onAddChips: () => void }) {
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  if (view.legal) return null;
  return (
    <div className="status-bar">
      <RequestPending view={view} send={send} />
      {view.you.seat === null && !view.you.request && view.started && !view.ended && <p>Pick an empty seat to sit down.</p>}
      {view.started && !view.paused && !view.ended && view.status === "WAITING" && !view.nextHandAt && <p>Waiting for more players with chips…</p>}
      {me?.status === "SITTING_OUT" && !view.ended && (
        <button className="btn btn-primary" disabled={pending} onClick={() => void send({ type: "SIT_IN" })}>
          I'm back
        </button>
      )}
      {me?.status === "BUSTED" && !view.ended && (
        <div className="rebuy">
          <span>Out of chips.</span>
          <button className="btn btn-primary" disabled={pending} onClick={onAddChips}>
            Buy in again
          </button>
        </div>
      )}
      {view.you.pendingChips > 0 && <p>+{formatChips(view.you.pendingChips)} chips will be added after this hand.</p>}
      <PostHandActions view={view} send={send} />
      <NextHand view={view} />
    </div>
  );
}

function NextHand({ view }: { view: TableView }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!view.nextHandAt) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [view.nextHandAt]);
  if (!view.nextHandAt) return null;
  const secs = Math.max(0, Math.ceil((view.nextHandAt - now) / 1000));
  return <p className="next-hand">Next hand in {secs}</p>;
}

/** Add chips: any amount at or above the min buy-in, no maximum (RQ-44). */
function BuyInDialog({ view, onClose, send }: { view: TableView; onClose: () => void; send: Send }) {
  const [text, setText] = useState(String(view.config.minBuyIn));
  const [busy, setBusy] = useState(false);
  const error = buyInError(text, view.config.minBuyIn);
  const midHand = view.hand !== null && view.hand.status !== "CLOSED" && view.hand.seats.some((s) => s.seat === view.you.seat);
  const submit = async () => {
    if (error) return;
    setBusy(true);
    const r = await send({ type: "REBUY", amount: Number(text) });
    setBusy(false);
    if (r.type === "ACK") onClose();
  };
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="buyin-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="buyin-title">Add chips</h2>
        <label className={error ? "field field-invalid" : "field"}>
          Amount (at least {formatChips(view.config.minBuyIn)}, no maximum)
          <input
            value={text}
            inputMode="numeric"
            pattern="[1-9][0-9]*"
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby="buyin-error"
            onChange={(e) => setText(e.target.value.replace(/\s/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && void submit()}
          />
          {error && (
            <span id="buyin-error" className="field-error" role="alert">
              {error}
            </span>
          )}
        </label>
        <div className="chip-presets">
          {[1, 2, 5].map((m) => (
            <button key={m} className="btn btn-preset" onClick={() => setText(String(view.config.minBuyIn * m))}>
              {formatChips(view.config.minBuyIn * m)}
            </button>
          ))}
        </div>
        <p className="hint">{midHand ? "You're in a hand: the chips are added when it ends." : "Play chips only. Settle up outside the app."}</p>
        <div className="dialog-actions">
          <button className="btn btn-fold" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || error !== null} onClick={() => void submit()}>
            Add chips
          </button>
        </div>
      </div>
    </div>
  );
}

/** Screen-reader announcements for turn changes and results (design.md §11). Never odds or hand strength. */
function Announcer({ view }: { view: TableView }) {
  let text = "";
  const hand = view.hand;
  if (view.legal) {
    const pot = hand ? hand.potTotal : 0;
    text = `Your turn. ${view.legal.canCheck ? "You can check." : `To call ${view.legal.callAmount}.`} Pot ${pot}.`;
  } else if (hand?.result) {
    const reveals = hand.result.reveals.map((r) => `${view.seats.find((s) => s.seat === r.seat)?.player?.nickname ?? "Seat " + r.seat} shows ${cardsLabel(r.cards)}`);
    text = `Hand over. ${reveals.join(". ")}`;
  }
  return (
    <div className="sr-only" aria-live="polite">
      {text}
    </div>
  );
}
