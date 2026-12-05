import { REACTION_COOLDOWN_MS, type QuickPhrase, type Reaction, type TableView } from "@vegas/protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { planCues, type Plan } from "../lib/cuePlan";
import { getPrefs, speedFactor, usePrefs } from "../lib/prefs";
import { play } from "../lib/sound";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import type { Point } from "../lib/layout";
import { anchorSeat, stagePercentPositions } from "../game/seating";
import { CounterTable } from "./counter/CounterTable";
import { useStage } from "./counter/useStage";
import { Button } from "../ui/controls";
import { Dialog } from "../ui/panels";
import { navigate } from "../lib/router";
import { buyInError } from "../lib/validate";
import { CenterCard } from "./CenterCard";
import { HostApproval } from "./counter/HostApproval";
import { HighHand } from "./counter/HighHand";
import { SeatRequest } from "./counter/SeatRequest";
import { FlightLayer, type LiveReaction } from "./Effects";
import type { SeatReaction } from "../ui/table";
import { REACTION_CHARS, ReactionTray as NewReactionTray } from "../ui/content";
import { LedgerPanel } from "./LedgerPanel";
import { SettingsWindow } from "./SettingsWindow";
import { PlayersPanel } from "./counter/PlayersPanel";
import { ChatPanel } from "./ChatPanel";
import { HandLog } from "./HandLog";
import { ActionBanner } from "../ui/panels";
import { lastAction } from "../game/handlog";
import { unreadCount } from "../game/feed";
import { useTableSocket } from "./useTableSocket";

export function TableScreen({ tableId, guestToken }: { tableId: string; guestToken: string }) {
  const { view, status, notice, clearNotice, send, pending, serverNow, reactions, react, ledger, chat, log, retry } = useTableSocket(tableId, guestToken);
  const [seenChat, setSeenChat] = useState<string | null>(null);
  const prefs = usePrefs();
  const [panel, setPanel] = useState<Panel | null>(null);
  const fit = useStage((panel === "chat" || panel === "log") && window.innerWidth >= 1656);
  const anchor = view ? anchorSeat(view) : 1;
  const positions = useMemo(() => (view ? stagePercentPositions(fit.frame, view.config.maxSeats, anchor) : new Map<number, Point>()), [view?.config.maxSeats, anchor, fit.frame]);
  const { plan, planKey } = usePlan(view, positions, speedFactor(prefs.animation), fit.frame === "phone" ? "portrait" : "landscape");
  const [sitSeat, setSitSeat] = useState<number | null>(null);
  const [chipsOpen, setChipsOpen] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!cooling) return;
    const id = setTimeout(() => setCooling(false), REACTION_COOLDOWN_MS);
    return () => clearTimeout(id);
  }, [cooling]);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [approvalCollapsed, setApprovalCollapsed] = useState(false);

  const yourTurn = Boolean(view?.legal);
  // P10b action banner (NEW): the last action in each snapshot, for 2 s; the next action replaces it. Always on.
  const [actionBanner, setActionBanner] = useState<{ key: number; name: string; text: string } | null>(null);
  useEffect(() => {
    if (!view) return;
    const a = lastAction(view, view.cues);
    if (!a) return;
    setActionBanner((b) => ({ key: (b?.key ?? 0) + 1, name: a.name, text: a.text }));
    const id = setTimeout(() => setActionBanner(null), 2000);
    return () => clearTimeout(id);
  }, [view]);
  // Your-turn alert (P4): "Your turn" in the tab title while the action is on you.
  useEffect(() => {
    if (!yourTurn || !prefs.turnAlert) return;
    const before = document.title;
    document.title = `Your turn · ${view?.name ?? "Vegas"}`;
    return () => void (document.title = before);
  }, [yourTurn, prefs.turnAlert]);
  // S3: on phone the request card collapses to the header badge by itself when it is your turn.
  useEffect(() => {
    if (yourTurn) setApprovalCollapsed(true);
  }, [yourTurn]);
  const now = useClock(serverNow, 250);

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
  const banner = actionBanner;
  const canPick = view.you.seat === null && view.you.request === null && !view.ended;
  const openPanel = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const unread = panel === "chat" ? 0 : unreadCount(chat, seenChat, view.you.alias);
  return (
    <>
      <CounterTable
        view={view}
        fit={fit}
        now={now}
        onPickSeat={canPick ? setSitSeat : null}
        selectedSeat={sitSeat}
        reconnecting={status === "reconnecting"}
        onRetry={retry}
        onResume={() => void send({ type: "RESUME" })}
        header={{
          send,
          unread,
          open: panel,
          onPanel: openPanel,
          onAddChips: () => setChipsOpen(true),
          onReactions: () => setReactOpen((o) => !o),
          reactionsOpen: reactOpen,
          onEndSession: () => setConfirmEnd(true),
          requestsCollapsed: approvalCollapsed,
          onRequests: () => setApprovalCollapsed(false),
        }}
        notices={
          <>
            {/* SPEC-GAP: a seat request and a new high hand at once are not drawn; the request wins the slot. */}
            {view.requests.length + view.chipRequests.length > 0 ? <HostApproval view={view} frame={fit.frame} send={send} collapsed={approvalCollapsed} onCollapse={() => setApprovalCollapsed(true)} /> : <HighHand view={view} frame={fit.frame} />}
          </>
        }
        console={{ send, pending, onAct: act, onSit: setSitSeat, onAddChips: () => setChipsOpen(true), onChat: () => setPanel("chat"), onSettings: () => setPanel("game") }}
        effects={
          <>
            {plan && <FlightLayer planKey={planKey} flights={plan.flights} labels={plan.labels} />}
            {banner && (
              <div key={banner.key} className={`t-banner t-banner--${fit.frame}`}>
                <ActionBanner name={banner.name} text={banner.text} phone={fit.frame === "phone"} />
              </div>
            )}
          </>
        }
        reactions={seatReactions(reactions)}
        overlay={
          sitSeat !== null ? (
            <SeatRequest view={view} seat={sitSeat} frame={fit.frame} onClose={() => setSitSeat(null)} send={send} />
          ) : reactOpen && view.you.seat !== null ? (
            // P12: the eight Fluent emoji and the quick phrases (NEW).
            <div className={`t-react t-react--${fit.frame}`}>
              <NewReactionTray
                cooling={cooling}
                onReact={(name) => {
                  const ch = Object.entries(REACTION_CHARS).find(([, n]) => n === name)?.[0];
                  if (ch) react({ emoji: ch as Reaction });
                  setCooling(true);
                  setReactOpen(false);
                }}
                onPhrase={(p) => {
                  react({ phrase: p as QuickPhrase });
                  setCooling(true);
                  setReactOpen(false);
                }}
              />
            </div>
          ) : null
        }
      />
      <CenterOverlay view={view} send={send} onLedger={() => setPanel("ledger")} />
      <Announcer view={view} />
      {panel === "roster" && <PlayersPanel view={view} send={send} frame={fit.frame} onClose={() => setPanel(null)} />}
      {(panel === "players" || panel === "game" || panel === "prefs") && <SettingsWindow view={view} send={send} tab={panel} onTab={setPanel} onClose={() => setPanel(null)} frame={fit.frame} />}
      {panel === "chat" && (
        <ChatPanel
          view={view}
          messages={chat}
          send={send}
          frame={fit.frame}
          docked={fit.wide}
          unread={unreadCount(chat, seenChat, view.you.alias)}
          onClose={() => {
            setSeenChat(chat.at(-1)?.id ?? null);
            setPanel(null);
          }}
          onSeen={setSeenChat}
          onTakeSeat={() => {
            setPanel(null);
            const open = view.seats.find((s) => s.player === null);
            if (open && canPick) setSitSeat(open.seat);
          }}
        />
      )}
      {panel === "log" && <HandLog view={view} lines={log} ledger={ledger} frame={fit.frame} docked={fit.wide} onClose={() => setPanel(null)} onSettings={() => setPanel("players")} />}
      {panel === "ledger" && <LedgerPanel ledger={ledger} view={view} send={send} frame={fit.frame} onClose={() => setPanel(null)} />}
      {chipsOpen && <BuyInDialog view={view} onClose={() => setChipsOpen(false)} send={send} />}
      {confirmEnd && (
        <Dialog
          variant="alert"
          title="End the session?"
          onClose={() => setConfirmEnd(false)}
          footer={
            <>
              <Button onClick={() => setConfirmEnd(false)}>Keep playing</Button>
              <Button
                variant="danger"
                icon="power"
                onClick={() => {
                  setConfirmEnd(false);
                  void send({ type: "END_SESSION" });
                }}
              >
                End session
              </Button>
            </>
          }
        >
          <p className="t-dialog-text">The current hand finishes first. Then everyone sees the final ledger and settle-up.</p>
        </Dialog>
      )}
      {notice && (
        <div className="toast" role="alert" onClick={clearNotice}>
          {notice}
        </div>
      )}
    </>
  );
}

/** Server-time clock for countdowns, ticking every `ms`. */
function useClock(serverNow: () => number, ms: number): number {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [serverNow, ms]);
  return now;
}

/** Ready / waiting / paused / ended card over the middle of the felt. */
function CenterOverlay({ view, send, onLedger }: { view: TableView; send: Send; onLedger: () => void }) {
  // The waiting room (S4, S5) and the paused card (S7) are on the table now; the ended card stays until E7.
  const showing = view.ended;
  if (!showing) return null;
  return (
    <div className="center-overlay">
      <CenterCard view={view} send={send} onLedger={onLedger} />
    </div>
  );
}

type Send = ReturnType<typeof useTableSocket>["send"];
/** Panels opened from the Menu. */
export type Panel = "ledger" | "chat" | "log" | "players" | "game" | "prefs" | "roster";

/** Computes the animation plan for each new snapshot, plays its sounds, and the "your turn" chime. */
function usePlan(view: TableView | null, positions: ReadonlyMap<number, { x: number; y: number }>, speed: number, orientation: "landscape" | "portrait"): { plan: Plan | null; planKey: number } {
  const prev = useRef<TableView | null>(null);
  const [state, setState] = useState<{ plan: Plan | null; planKey: number }>({ plan: null, planKey: 0 });
  useEffect(() => {
    if (!view) return;
    const before = prev.current;
    prev.current = view;
    if (view.cues.length === 0 && before) {
      if (!before.legal && view.legal && getPrefs().turnAlert) play("yourTurn");
      return;
    }
    // A hidden tab (another app or browser tab in front) gets no animations or sounds: when the player comes
    // back they see the current state at once instead of a backlog of queued motion.
    const hidden = document.visibilityState === "hidden";
    const plan = planCues(before, view, positions, hidden ? 0 : speed, orientation);
    if (!hidden) for (const s of plan.sounds) play(s.name, s.at);
    if (view.legal && !before?.legal && getPrefs().turnAlert) play("yourTurn", plan.total);
    setState((st) => ({ plan, planKey: st.planKey + 1 }));
    // positions and speed are read when a snapshot arrives; changing them does not re-trigger a plan.
  }, [view]);
  return state;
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

/** The newest reaction per seat (P12), as the seat's bubble. */
function seatReactions(list: readonly LiveReaction[]): ReadonlyMap<number, SeatReaction> {
  const out = new Map<number, SeatReaction>();
  for (const r of list) {
    if (r.phrase) out.set(r.seat, { text: r.phrase });
    else if (r.emoji) {
      const name = REACTION_CHARS[r.emoji];
      if (name) out.set(r.seat, { emoji: name, label: r.emoji });
    }
  }
  return out;
}
