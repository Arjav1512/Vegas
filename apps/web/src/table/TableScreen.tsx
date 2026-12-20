import { REACTION_COOLDOWN_MS, type QuickPhrase, type Reaction, type TableView } from "@vegas/protocol";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { planCues, type Plan } from "../lib/cuePlan";
import { getPrefs, usePrefs } from "../lib/prefs";
import { motionSpeed } from "../lib/motion";
import { play } from "../lib/sound";
import { cardsLabel } from "../lib/cards";
import type { Point } from "../lib/layout";
import { anchorSeat, betPositions, stagePercentPositions } from "../game/seating";
import { boardModel, shownCounts } from "../game/tableModel";
import { CounterTable } from "./counter/CounterTable";
import { MotionPlanContext } from "./motionPlan";
import { useStage } from "./counter/useStage";
import { HostApproval } from "./counter/HostApproval";
import { HighHand } from "./counter/HighHand";
import { SeatRequest } from "./counter/SeatRequest";
import { FlightLayer } from "./counter/Flights";
import type { LiveReaction } from "./useTableSocket";
import type { SeatReaction } from "../ui/table";
import { REACTION_CHARS, ReactionTray } from "../ui/content";
import { LedgerPanel } from "./LedgerPanel";
import { SettingsWindow } from "./SettingsWindow";
import { PlayersPanel } from "./counter/PlayersPanel";
import { AddChips } from "./counter/AddChips";
import { EndSession } from "./counter/EndSession";
import { ChatPanel } from "./ChatPanel";
import { HandLog } from "./HandLog";
import { ActionBanner } from "../ui/panels";
import { lastAction } from "../game/handlog";
import { sessionStart } from "../game/ledger";
import { EntryLoading, EntryNotice, LinkInvalid } from "../pages/LinkInvalid";
import { recordFromView } from "../lib/fairnessRecords";
import { SessionEnded } from "../pages/SessionEnded";
import { clearAnnouncement, useAnnouncement } from "../account/welcome";
import { PhoneToast, ToastProvider, ToastStack, useToastStack } from "./toasts";
import { useKeepSession } from "../account/KeepSession";
import { unreadCount } from "../game/feed";
import { useTableSocket } from "./useTableSocket";

export function TableScreen({ tableId, guestToken }: { tableId: string; guestToken: string | null }) {
  const { view, status, notice, clearNotice, send, pending, serverNow, reactions, react, ledger, reveal, chat, log, retry } = useTableSocket(tableId, guestToken);
  // Verifiable shuffle: this device keeps each hand's commitments and what it saw, to check after the session.
  useEffect(() => {
    if (view?.fairness) recordFromView(tableId, view, view.fairness);
  }, [tableId, view]);
  const [seenChat, setSeenChat] = useState<string | null>(null);
  const prefs = usePrefs();
  const [panel, setPanel] = useState<Panel | null>(null);
  const fit = useStage((panel === "chat" || panel === "log") && window.innerWidth >= 1656);
  const anchor = view ? anchorSeat(view) : 1;
  // QA-12: on a short phone your cards are in the console layer, apart from the table; flights to you go there.
  const hero = fit.split?.hero;
  const positions = useMemo(
    () => (view ? stagePercentPositions(fit.frame, view.config.maxSeats, anchor, hero) : new Map<number, Point>()),
    [view?.config.maxSeats, anchor, fit.frame, hero?.x, hero?.y],
  );
  // Chips fly to and from the bet pills themselves; words about a seat that shows its cards float beside them.
  const spots = useMemo(() => (view ? betPositions(fit.frame, view.config.maxSeats, anchor, shownCounts(view), boardModel(view).length) : undefined), [view, fit.frame, anchor]);
  const { plan, planKey } = usePlan(view, positions, prefs.animation === "off" ? 0 : motionSpeed(), fit.frame === "phone" ? "portrait" : "landscape", spots);
  const motionPlan = useMemo(() => (plan ? { plan, key: planKey } : null), [plan, planKey]);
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
  const [actionBanner, setActionBanner] = useState<{ key: number; name: string; text: string; player: number } | null>(null);
  useEffect(() => {
    if (!view) return;
    const a = lastAction(view, view.cues);
    if (!a) return;
    setActionBanner((b) => ({ key: (b?.key ?? 0) + 1, name: a.name, text: a.text, player: a.seat }));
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

  // E3: every notice from the socket becomes a toast (errors stay until dismissed).
  const toasts = useToastStack();
  const { push: pushToast } = toasts;
  useEffect(() => {
    if (!notice) return;
    pushToast(notice);
    clearNotice();
  }, [notice, clearNotice, pushToast]);
  // P5: "Account created. Welcome to Vegas." after signing up from the table.
  const announced = useAnnouncement();
  useEffect(() => {
    if (!announced) return;
    pushToast({ kind: "success", text: announced.text });
    clearAnnouncement(announced.id);
  }, [announced, pushToast]);
  // A4 then A5: a guest moves this session to their account; the result is a toast in the toast slot (desktop: the
  // table's top left; phone: the header), never over the action buttons.
  const keepSession = useKeepSession({
    tableName: view?.name ?? "",
    send,
    phone: fit.frame === "phone",
    onResult: (r) => pushToast(r.ok ? { kind: "success", text: "Saved to your account" } : { kind: "error", text: r.message }),
  });

  if (status === "removed") {
    return (
      <EntryNotice icon="door" title="You were removed from this table" join={false}>
        The host removed you. Your chips were cashed out in the ledger.
      </EntryNotice>
    );
  }
  if (status === "tooMany") {
    // SPEC-GAP: no screen specifies "open in too many tabs"; uses the E-series entry notice unchanged (SEC-02).
    return (
      <EntryNotice icon="door" title="This table is open in too many tabs" join={false}>
        Close one of the other tabs, then reload this page.
      </EntryNotice>
    );
  }
  if (status === "denied") {
    return <LinkInvalid />;
  }
  if (!view) return <EntryLoading text="Connecting to the table…" />;
  // E7: once the session has ended the table gives way to the results.
  if (view.ended) return <SessionEnded view={view} ledger={ledger} send={send} reveal={reveal} />;

  const act = (action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number) =>
    void send(amount === undefined ? { type: "ACTION", handNumber: view.handNumber, action } : { type: "ACTION", handNumber: view.handNumber, action, amount });
  const banner = actionBanner;
  const canPick = view.you.seat === null && view.you.request === null && !view.ended;
  const openPanel = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const unread = panel === "chat" ? 0 : unreadCount(chat, seenChat, view.you.alias);
  return (
    <ToastProvider value={pushToast}>
      <MotionPlanContext.Provider value={motionPlan}>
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
          since: sessionStart(ledger),
          // Only while a toast is showing: the header gives its whole slot to any toast it is handed, so an element
          // that renders nothing would leave phones without the header (and its Menu).
          toast: fit.frame === "phone" && toasts.toasts.length > 0 ? <PhoneToast toasts={toasts.toasts} onDismiss={toasts.dismiss} /> : undefined,
        }}
        notices={
          <>
            {fit.frame === "desktop" && <ToastStack toasts={toasts.toasts} onDismiss={toasts.dismiss} />}
            {/* SPEC-GAP: a seat request and a new high hand at once are not drawn; the request wins the slot. */}
            {view.requests.length + view.chipRequests.length > 0 ? <HostApproval view={view} frame={fit.frame} send={send} collapsed={approvalCollapsed} onCollapse={() => setApprovalCollapsed(true)} /> : <HighHand view={view} frame={fit.frame} />}
          </>
        }
        console={{ send, pending, onAct: act, onSit: setSitSeat, onAddChips: () => setChipsOpen(true), onChat: () => setPanel("chat"), onSettings: () => setPanel("game"), onKeepSession: keepSession.start }}
        chips={plan && <FlightLayer planKey={planKey} kind="chips" flights={plan.flights} phone={fit.frame === "phone"} />}
        effects={
          <>
            {plan && <FlightLayer planKey={planKey} kind="card" flights={plan.flights} labels={plan.labels} phone={fit.frame === "phone"} />}
            {banner && (
              <div key={banner.key} className={`t-banner t-banner--${fit.frame}`}>
                <ActionBanner player={banner.player} name={banner.name} text={banner.text} phone={fit.frame === "phone"} />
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
              <ReactionTray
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
      </MotionPlanContext.Provider>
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
      {panel === "ledger" && <LedgerPanel ledger={ledger} view={view} send={send} frame={fit.frame} now={now} onClose={() => setPanel(null)} />}
      {chipsOpen && <AddChips view={view} frame={fit.frame} onClose={() => setChipsOpen(false)} send={send} />}
      {confirmEnd && (
        <EndSession
          ledger={ledger}
          now={now}
          frame={fit.frame}
          onCancel={() => setConfirmEnd(false)}
          onEnd={() => {
            setConfirmEnd(false);
            void send({ type: "END_SESSION" });
          }}
        />
      )}
      {keepSession.dialog}
    </ToastProvider>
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

/** Panels opened from the Menu. */
export type Panel = "ledger" | "chat" | "log" | "players" | "game" | "prefs" | "roster";

/** Computes the animation plan for each new snapshot, plays its sounds, and the "your turn" chime. */
function usePlan(view: TableView | null, positions: ReadonlyMap<number, { x: number; y: number }>, speed: number, orientation: "landscape" | "portrait", spots: ReturnType<typeof betPositions> | undefined): { plan: Plan | null; planKey: number } {
  const prev = useRef<TableView | null>(null);
  const [state, setState] = useState<{ plan: Plan | null; planKey: number }>({ plan: null, planKey: 0 });
  // Before the browser paints: a card about to be dealt must not show face up for a frame first.
  useLayoutEffect(() => {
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
    const plan = planCues(before, view, positions, hidden ? 0 : speed, orientation, spots);
    if (!hidden) for (const s of plan.sounds) play(s.name, s.at);
    if (view.legal && !before?.legal && getPrefs().turnAlert) play("yourTurn", plan.total);
    setState((st) => ({ plan, planKey: st.planKey + 1 }));
    // positions and speed are read when a snapshot arrives; changing them does not re-trigger a plan.
  }, [view]);
  return state;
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
