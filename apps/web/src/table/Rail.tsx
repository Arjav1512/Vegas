import type { TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import { copyText } from "../lib/clipboard";
import { setPrefs, usePrefs } from "../lib/prefs";
import { navigate } from "../lib/router";
import { invitePath } from "../lib/session";
import type { useTableSocket } from "./useTableSocket";
import type { Panel } from "./TableScreen";
import { VARIANT_SHORT } from "../game/settings";
import { formatChips } from "../lib/amount";

type Send = ReturnType<typeof useTableSocket>["send"];

/** Left rail: Menu, Leave seat, Away (design.md §4.12). Menu items never sit beside the action buttons. */
export function LeftRail({ view, send, onOpen, onAddChips, unread }: { view: TableView; send: Send; onOpen: (p: Panel) => void; onAddChips: () => void; unread: number }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  const invite = invitePath(view.tableId);
  const away = me?.status === "SITTING_OUT";
  return (
    <nav className="left-rail" aria-label="Table menu">
      <div className="menu-wrap">
        <button className="rail-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
          <span className="rail-icon" aria-hidden="true">
            ☰
          </span>
          Menu
        </button>
        {open && (
          <div className="menu" role="menu" onClick={() => setOpen(false)}>
            <button role="menuitem" onClick={() => onOpen("ledger")}>
              Ledger
            </button>
            {view.you.canManage && (
              <button role="menuitem" onClick={() => onOpen("players")}>
                Players
              </button>
            )}
            <button role="menuitem" onClick={() => onOpen("game")}>
              {view.you.canManage ? "Game settings" : "Table rules"}
            </button>
            {view.config.liveLog && (
              <button role="menuitem" onClick={() => onOpen("log")}>
                Live log
              </button>
            )}
            <button role="menuitem" onClick={() => onOpen("prefs")}>
              Preferences
            </button>
            {me && (
              <button role="menuitem" onClick={onAddChips}>
                Add chips
              </button>
            )}
            {invite && (
              <button role="menuitem" onClick={() => void copyText(location.origin + invite).then(setCopied)}>
                {copied ? "Link copied" : "Share link"}
              </button>
            )}
            <button role="menuitem" onClick={() => navigate("/")}>
              Lobby
            </button>
          </div>
        )}
      </div>
      <button className="rail-btn" aria-label={unread > 0 ? `Chat, ${unread} unread` : "Chat"} onClick={() => onOpen("chat")}>
        <span className="rail-icon" aria-hidden="true">
          💬
        </span>
        Chat
        {unread > 0 && (
          <span className="badge" aria-hidden="true">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {me && (
        <button className="rail-btn" onClick={() => void send({ type: "LEAVE_SEAT" })}>
          <span className="rail-icon" aria-hidden="true">
            ⇥
          </span>
          Leave seat
        </button>
      )}
      {me && (
        <button className={`rail-btn${away ? " on" : ""}`} aria-pressed={away} onClick={() => void send({ type: away ? "SIT_IN" : "SIT_OUT" })}>
          <span className="rail-icon" aria-hidden="true">
            {away ? "▶" : "⏸"}
          </span>
          {away ? "I'm back" : "Away"}
        </button>
      )}
    </nav>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {on ? (
        <>
          <path d="M16.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 6a8.5 8.5 0 0 1 0 12" />
        </>
      ) : (
        <path d="M17 9l5 6M22 9l-5 6" />
      )}
    </svg>
  );
}

/** Top right: sound toggle for everyone; Pause/Resume and End session for the host. */
export function TopRight({ view, send }: { view: TableView; send: Send }) {
  const prefs = usePrefs();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const pausedOrPending = view.paused || view.pausePending;
  return (
    <div className="top-right">
      <div className="table-title">
        <strong>{view.name}</strong>
        <span>
          {VARIANT_SHORT[view.config.variant]} {view.blinds.smallBlind}/{view.blinds.bigBlind}
          {view.blinds.ante > 0 && ` (ante ${view.blinds.ante})`}
          {view.handNumber > 0 && ` · Hand ${view.handNumber}`}
        </span>
        {view.config.blindLevels && <LevelClock view={view} />}
        <div className="title-pills">
          {view.jackpot && <span className="pill">Jackpot {formatChips(view.jackpot.balance)}</span>}
          {view.highHand && (
            <span className="pill" title={`Hand ${view.highHand.handNumber}`}>
              High hand: {view.highHand.nickname}, {view.highHand.handName.toLowerCase()}
            </span>
          )}
          {view.bombPotNext && <span className="pill">Bomb pot next hand</span>}
          {view.pendingSettings && <span className="pill">New settings next hand</span>}
        </div>
      </div>
      <div className="top-buttons">
        <button className="icon-btn" aria-pressed={prefs.sound} aria-label={prefs.sound ? "Mute sounds" : "Turn sounds on"} title={prefs.sound ? "Mute sounds" : "Turn sounds on"} onClick={() => setPrefs({ sound: !prefs.sound })}>
          <SpeakerIcon on={prefs.sound} />
        </button>
        {view.you.canManage && view.started && !view.ended && (
          <button className="icon-btn" aria-label={pausedOrPending ? "Resume the game" : "Pause the game"} title={pausedOrPending ? "Resume the game" : "Pause the game"} onClick={() => void send({ type: pausedOrPending ? "RESUME" : "PAUSE" })}>
            {pausedOrPending ? "▶" : "❚❚"}
          </button>
        )}
        {view.you.isHost && !view.ended && (
          <button className="icon-btn" aria-label="End session" title="End session" onClick={() => setConfirmEnd(true)}>
            ■
          </button>
        )}
      </div>
      {view.pausePending && <span className="pill">Pausing after this hand</span>}
      {confirmEnd && (
        <div className="dialog-backdrop" onClick={() => setConfirmEnd(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="end-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="end-title">End the session?</h2>
            <p className="hint">The current hand finishes, then no more hands are dealt. Final stacks are shown to everyone.</p>
            <div className="dialog-actions">
              <button className="btn btn-fold" onClick={() => setConfirmEnd(false)}>
                Keep playing
              </button>
              <button
                className="btn btn-reject"
                onClick={() => {
                  setConfirmEnd(false);
                  void send({ type: "END_SESSION" });
                }}
              >
                End session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Rising blinds: the level and a countdown to the next one (play time only). */
function LevelClock({ view }: { view: TableView }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const next = view.blinds.nextLevelAt;
  const left = next ? Math.max(0, Math.ceil((next - now) / 1000)) : null;
  return (
    <span className="level-clock">
      Level {view.blinds.level}
      {left !== null && ` · next in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
    </span>
  );
}
