// Table header (docs/design-system/components/header.md) and the Menu (screens/P1Menu.md), wired to the existing
// table actions. Presentation plus local open/closed state only; every change goes out through `send` or callbacks.
import { usePushToast } from "../toasts";
import { blindsAtLevel, type TableView } from "@vegas/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { gameLabel, newHighHand, phoneGameLine } from "../../game/tableModel";
import { formatDuration } from "../../game/ledger";
import { copyText } from "../../lib/clipboard";
import { invitePath } from "../../lib/session";
import {
  Header,
  Menu,
  type HeaderPill,
  type HeaderTool,
  type MenuItem,
} from "../../ui/panels";
import { Switch, Tag } from "../../ui/controls";
import type { Frame } from "../../game/seating";
import type { useTableSocket } from "../useTableSocket";
import type { Panel } from "../TableScreen";

type Send = ReturnType<typeof useTableSocket>["send"];

function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Header pills, in the order the design shows them. */
export function headerPills(view: TableView, now: number): HeaderPill[] {
  const pills: HeaderPill[] = [];
  if (view.config.blindLevels && view.blinds.nextLevelAt) {
    // "Level 2 · 2/4 in 8:12": the next level, its blinds, and when it starts.
    const next = blindsAtLevel(
      {
        smallBlind: view.config.smallBlind,
        bigBlind: view.config.bigBlind,
        ante: view.config.ante,
      },
      view.blinds.level,
    );
    pills.push({
      kind: "level",
      text: (
        <>
          Level {view.blinds.level + 1} · {next.smallBlind}/{next.bigBlind} in{" "}
          <span className="num">{mmss(view.blinds.nextLevelAt - now)}</span>
        </>
      ),
    });
  }
  if (view.you.seat === null)
    pills.push({ kind: "watching", text: "Watching" });
  if (!view.started) pills.push({ kind: "not-started", text: "Not started" });
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  if (me?.status === "SITTING_OUT")
    pills.push({ kind: "sitting-out", text: "Sitting out" });
  if (view.hand?.bombPot && view.hand.status !== "CLOSED")
    pills.push({
      kind: "bomb",
      text:
        view.hand.boards.length > 1 ? "Bomb pot · double board" : "Bomb pot",
    });
  else if (view.bombPotNext)
    pills.push({ kind: "bomb", text: "Bomb pot next hand" });
  if (view.highHand)
    pills.push({
      kind: "high-hand",
      text: `High hand: ${view.highHand.nickname} · ${view.highHand.handName}`,
    });
  if (view.jackpot)
    pills.push({
      kind: "jackpot",
      text: (
        <>
          Jackpot{" "}
          <span className="num">
            {/* H9: the pill drops to what is left as soon as the jackpot is hit (it is paid when the hand closes). */}
            {Math.max(
              0,
              view.jackpot.balance - (view.jackpotHit?.total ?? 0),
            ).toLocaleString("en-US")}
          </span>
        </>
      ),
    });
  // SPEC-GAP: "New settings next hand" and "Pausing after this hand" are not drawn; shown as neutral pills.
  if (view.pendingSettings)
    pills.push({ kind: "not-started", text: "New settings next hand" });
  if (view.pausePending)
    pills.push({ kind: "not-started", text: "Pausing after this hand" });
  // SPEC-GAP: the design shows the live log's note inside the panel only; a pill tells everyone it is on (INV-9).
  if (view.config.liveLog) pills.push({ kind: "not-started", text: "Live log on" });
  const waiting = view.requests.length + view.chipRequests.length;
  if (view.you.canManage && waiting > 0)
    pills.push({
      kind: "requests",
      text: waiting === 1 ? "1 request" : `${waiting} requests`,
    });
  return pills;
}

export interface TableHeaderProps {
  readonly view: TableView;
  readonly frame: Frame;
  readonly send: Send;
  readonly unread: number;
  readonly open: Panel | null;
  readonly onPanel: (p: Panel) => void;
  readonly onAddChips: () => void;
  readonly onReactions: () => void;
  readonly reactionsOpen: boolean;
  readonly onEndSession: () => void;
  /** Phone: a toast takes the header slot (E3). */
  readonly toast?: ReactNode;
  /** Server time, for the level countdown. */
  readonly now: number;
  /** Phone: the host's request card is collapsed, so the header shows the request badge that reopens it (S3b). */
  readonly requestsCollapsed?: boolean | undefined;
  readonly onRequests?: (() => void) | undefined;
  /** Dev harness and visual tests only: the menu starts open (P1). */
  readonly initialMenuOpen?: boolean | undefined;
  /** When the session started (server ms), for "You · host · 2h 14m" in the menu. */
  readonly since?: number | null | undefined;
}

export function TableHeader({
  view,
  frame,
  send,
  unread,
  open,
  onPanel,
  onAddChips,
  onReactions,
  reactionsOpen,
  onEndSession,
  toast,
  now,
  requestsCollapsed,
  onRequests,
  initialMenuOpen,
  since,
}: TableHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(initialMenuOpen ?? false);
  const [menuKeyboard, setMenuKeyboard] = useState(false);
  const phone = frame === "phone";
  const tools: HeaderTool[] = phone
    ? [
        {
          icon: "smile",
          label: "Reactions",
          onClick: onReactions,
          selected: reactionsOpen,
        },
        {
          icon: "chat",
          label: "Chat",
          onClick: () => onPanel("chat"),
          badge: unread || undefined,
          selected: open === "chat",
        },
      ]
    : [
        {
          icon: "ledger",
          label: "Ledger",
          onClick: () => onPanel("ledger"),
          selected: open === "ledger",
        },
        {
          icon: "log",
          label: "Hand log",
          onClick: () => onPanel("log"),
          selected: open === "log",
        },
        {
          icon: "smile",
          label: "Reactions",
          onClick: onReactions,
          selected: reactionsOpen,
        },
        {
          icon: "chat",
          label: "Chat",
          onClick: () => onPanel("chat"),
          badge: unread || undefined,
          selected: open === "chat",
        },
      ];
  const menu: HeaderTool = {
    icon: phone ? "menu" : "more",
    label: "Menu",
    onClick: (e?: { detail?: number }) => {
      // Opened from the keyboard (Enter / Space: detail 0): focus the first item; from a click, no focus ring.
      setMenuKeyboard(e?.detail === 0);
      setMenuOpen((o) => !o);
    },
    selected: menuOpen,
  };
  const next =
    view.config.blindLevels && view.blinds.nextLevelAt
      ? blindsAtLevel(
          {
            smallBlind: view.config.smallBlind,
            bigBlind: view.config.bigBlind,
            ante: view.config.ante,
          },
          view.blinds.level,
        )
      : null;
  return (
    <div className="t-header" data-testid="table-header">
      <Header
        phone={phone}
        tableName={view.name}
        game={gameLabel(view)}
        pills={headerPills(view, now).filter(
          (p) => !(menuOpen && p.kind === "requests"),
        )}
        tools={tools}
        menu={menu}
        sub={
          // H7 phone: during a bomb pot the game line reads "Bomb pot · double board" (the desktop pill's words).
          // H10 phone: for the hand it was made in, the game line names the new high hand.
          phone && view.jackpotHit ? (
            "Jackpot hit"
          ) : phone && newHighHand(view) ? (
            `High hand: ${view.highHand!.nickname} · ${view.highHand!.handName}`
          ) : phone && phoneGameLine(view) ? (
            phoneGameLine(view)
          ) : phone && view.hand?.bombPot && view.hand.status !== "CLOSED" ? (
            view.hand.boards.length > 1 ? (
              "Bomb pot · double board"
            ) : (
              "Bomb pot"
            )
          ) : (
            <>
              {gameLabel(view)}
              {next && view.blinds.nextLevelAt && (
                <>
                  {" · "}
                  {next.smallBlind}/{next.bigBlind} in{" "}
                  {mmss(view.blinds.nextLevelAt - now)}
                </>
              )}
            </>
          )
        }
        badge={
          phone &&
          requestsCollapsed &&
          view.you.canManage &&
          view.requests.length > 0
            ? {
                text:
                  view.requests.length === 1
                    ? "1 seat request"
                    : `${view.requests.length} seat requests`,
                onClick: onRequests,
              }
            : undefined
        }
        toast={toast}
      />
      {menuOpen && (
        <TableMenu
          view={view}
          frame={frame}
          send={send}
          onPanel={onPanel}
          onAddChips={onAddChips}
          onEndSession={onEndSession}
          onClose={() => setMenuOpen(false)}
          focusFirst={menuKeyboard}
          length={since ? formatDuration(now - since) : null}
        />
      )}
    </div>
  );
}

function TableMenu({
  view,
  frame,
  send,
  onPanel,
  onAddChips,
  onEndSession,
  onClose,
  focusFirst,
  length,
}: {
  focusFirst: boolean;
  length: string | null;
  view: TableView;
  frame: Frame;
  send: Send;
  onPanel: (p: Panel) => void;
  onAddChips: () => void;
  onEndSession: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const toast = usePushToast();
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  const away = me?.status === "SITTING_OUT";
  const [invite, setInvite] = useState(() => invitePath(view.tableId));
  // The latest onClose without re-running the effect: a re-run on each server frame would pull focus back to the first item.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    const onDown = (e: MouseEvent) => {
      if (
        ref.current &&
        !ref.current.contains(e.target as Node) &&
        !(e.target as HTMLElement).closest?.('[aria-label="Menu"]')
      )
        close.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    if (focusFirst)
      ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    else ref.current?.querySelector<HTMLElement>('[role="menu"]')?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [focusFirst]);
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const pausedOrPending = view.paused || view.pausePending;
  const items: MenuItem[] = [
    {
      id: "settings",
      label: view.you.canManage ? "Game settings" : "Table rules",
      icon: "settings",
      onSelect: run(() => onPanel("game")),
    },
    ...(view.you.canManage
      ? [
          {
            id: "players",
            label: "Players",
            icon: "user" as const,
            trailing:
              view.requests.length > 0 ? (
                <Tag variant="accent">
                  {view.requests.length} request
                  {view.requests.length > 1 ? "s" : ""}
                </Tag>
              ) : undefined,
            onSelect: run(() => onPanel("roster")),
          },
        ]
      : []),
    ...(frame === "phone"
      ? [
          {
            id: "ledger",
            label: "Ledger",
            icon: "ledger" as const,
            onSelect: run(() => onPanel("ledger")),
          },
          {
            id: "log",
            label: "Hand log",
            icon: "log" as const,
            onSelect: run(() => onPanel("log")),
          },
        ]
      : []),
    ...(me
      ? [
          {
            id: "chips",
            label: "Add chips",
            icon: "plus" as const,
            divider: true,
            onSelect: run(onAddChips),
          },
          {
            id: "away",
            label: "Sit out next hand",
            icon: "clock" as const,
            trailing: (
              <Switch
                checked={away}
                label="Sit out next hand"
                onChange={() =>
                  void send({ type: away ? "SIT_IN" : "SIT_OUT" })
                }
              />
            ),
            onSelect: () => void send({ type: away ? "SIT_IN" : "SIT_OUT" }),
          },
          {
            id: "stand",
            label: "Stand up",
            icon: "door" as const,
            onSelect: run(() => void send({ type: "LEAVE_SEAT" })),
          },
        ]
      : []),
    ...(invite
      ? [
          {
            id: "invite",
            label: copied ? "Link copied" : "Copy invite link",
            icon: "link" as const,
            divider: true,
            onSelect: () =>
              void copyText(location.origin + invite).then((ok) => {
                setCopied(ok);
                if (ok) toast({ kind: "success", text: "Invite link copied" });
              }),
          },
        ]
      : []),
    // SEC-05: the host or a co-host replaces the link; every older one stops working at once.
    ...(view.you.canManage && !view.ended
      ? [
          {
            id: "new-invite",
            label: "New invite link",
            icon: "link" as const,
            sub: "Old links stop working",
            ...(invite ? {} : { divider: true }),
            onSelect: () =>
              void send({ type: "NEW_INVITE" }).then(async (r) => {
                if (r.type !== "ACK") return;
                const path = invitePath(view.tableId);
                setInvite(path);
                const ok = path !== null && (await copyText(location.origin + path));
                toast({ kind: "success", text: ok ? "New invite link copied. Old links no longer work." : "New invite link ready. Old links no longer work." });
              }),
          },
        ]
      : []),
    {
      id: "verify",
      label: "Verify shuffle",
      icon: "shield",
      // Where the server deals with the verifiable shuffle (FAIRNESS), it opens on the results page when the session
      // ends; also before the first hand and between hands. Elsewhere it says it isn't here yet (owner, 2026-12-09).
      sub: view.shuffleVerifiable ? "When the session ends" : "Coming later",
      disabled: true,
    },
    ...(view.you.canManage && view.started && !view.ended
      ? [
          {
            id: "pause",
            label: pausedOrPending ? "Resume game" : "Pause game",
            icon: pausedOrPending ? ("play" as const) : ("pause" as const),
            divider: true,
            onSelect: run(
              () => void send({ type: pausedOrPending ? "RESUME" : "PAUSE" }),
            ),
          },
        ]
      : []),
    ...(view.you.isHost && !view.ended
      ? [
          {
            id: "end",
            label: "End session",
            icon: "power" as const,
            danger: true,
            onSelect: run(onEndSession),
          },
        ]
      : []),
  ];
  const role = view.you.isHost
    ? "host"
    : view.you.isCohost
      ? "co-host"
      : view.you.seat !== null
        ? "player"
        : "watching";
  return (
    <>
      {/* P1 phone: a sheet over a scrim. */}
      {frame === "phone" && <div className="t-menu-scrim" aria-hidden="true" />}
      <div ref={ref} className={`t-menu t-menu--${frame}`}>
        {frame === "phone" && (
          <span className="c-sheet__handle" aria-hidden="true" />
        )}
        <Menu
          label="Menu"
          // "You · host · 2h 14m": the length from the ledger's SESSION_STARTED row.
          head={{ name: view.name, sub: length ? `You · ${role} · ${length}` : `You · ${role}` }}
          items={items}
        />
      </div>
    </>
  );
}
