import type { TableView } from "@vegas/protocol";
import { useEffect, useMemo, useState } from "react";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import { orientationFor, seatPositions } from "../lib/layout";
import { navigate } from "../lib/router";
import { invitePath } from "../lib/session";
import { buyInError } from "../lib/validate";
import { ActionBar } from "./ActionBar";
import { Bets, Center } from "./Center";
import { Seat } from "./Seat";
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

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  // Plain-http LAN origins have no Clipboard API: fall back to a selected textarea.
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let copied: boolean;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  ta.remove();
  return copied;
}

export function TableScreen({ tableId, guestToken }: { tableId: string; guestToken: string }) {
  const { view, status, notice, clearNotice, send, pending, serverNow } = useTableSocket(tableId, guestToken);
  const orientation = useOrientation();
  const [sitSeat, setSitSeat] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chipsOpen, setChipsOpen] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3500);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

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

  return (
    <div className={`table-screen ${orientation}`}>
      <TopBar view={view} menuOpen={menuOpen} setMenuOpen={setMenuOpen} send={send} onAddChips={() => setChipsOpen(true)} />
      {status === "reconnecting" && (
        <div className="banner" role="status">
          Reconnecting… your seat is kept.
        </div>
      )}
      <TableArea view={view} orientation={orientation} serverNow={serverNow} onSit={setSitSeat} />
      <Announcer view={view} />
      <BottomArea view={view} pending={pending} send={send} onAddChips={() => setChipsOpen(true)} />
      {sitSeat !== null && <BuyInDialog view={view} mode={{ kind: "sit", seat: sitSeat }} onClose={() => setSitSeat(null)} send={send} />}
      {chipsOpen && <BuyInDialog view={view} mode={{ kind: "rebuy" }} onClose={() => setChipsOpen(false)} send={send} />}
      {notice && (
        <div className="toast" role="alert" onClick={clearNotice}>
          {notice}
        </div>
      )}
    </div>
  );
}

type Send = ReturnType<typeof useTableSocket>["send"];

function TopBar({ view, menuOpen, setMenuOpen, send, onAddChips }: { view: TableView; menuOpen: boolean; setMenuOpen: (b: boolean) => void; send: Send; onAddChips: () => void }) {
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  const invite = invitePath(view.tableId);
  const [copied, setCopied] = useState(false);
  return (
    <header className="topbar">
      <div className="menu-wrap">
        <button className="btn btn-menu" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen(!menuOpen)}>
          ☰ Menu
        </button>
        {menuOpen && (
          <div className="menu" role="menu" onClick={() => setMenuOpen(false)}>
            {invite && (
              <button role="menuitem" onClick={() => void copyText(location.origin + invite).then(setCopied)}>
                {copied ? "Invite link copied" : "Copy invite link"}
              </button>
            )}
            {me && me.status !== "SITTING_OUT" && (
              <button role="menuitem" onClick={() => void send({ type: "SIT_OUT" })}>
                Sit out next hand
              </button>
            )}
            {me && me.status === "SITTING_OUT" && (
              <button role="menuitem" onClick={() => void send({ type: "SIT_IN" })}>
                Sit in
              </button>
            )}
            {me && (
              <button role="menuitem" onClick={() => onAddChips()}>
                Add chips
              </button>
            )}
            {me && (
              <button role="menuitem" onClick={() => void send({ type: "LEAVE_SEAT" })}>
                Leave seat
              </button>
            )}
            <button role="menuitem" onClick={() => navigate("/")}>
              Lobby
            </button>
          </div>
        )}
      </div>
      <div className="table-title">
        <strong>{view.name}</strong>
        <span>
          NLHE {view.config.smallBlind}/{view.config.bigBlind}
          {view.handNumber > 0 && ` · Hand ${view.handNumber}`}
        </span>
      </div>
    </header>
  );
}

function TableArea({ view, orientation, serverNow, onSit }: { view: TableView; orientation: "landscape" | "portrait"; serverNow: () => number; onSit: (seat: number) => void }) {
  const positions = useMemo(() => seatPositions(view.config.maxSeats, view.you.seat, orientation), [view.config.maxSeats, view.you.seat, orientation]);
  const hero = view.you.seat !== null && view.turn?.seat === view.you.seat;
  return (
    <div className="table-area">
      <div className={`table ${orientation}${hero ? " hero-turn" : ""}`}>
        <div className="rail" />
        <div className="felt">
          <div className="betting-line" />
          <div className="wordmark" aria-hidden="true">
            VEGAS
          </div>
        </div>
        <Center view={view} />
        <Bets view={view} positions={positions} />
        {view.seats.map((slot) => (
          <Seat key={slot.seat} slot={slot} pos={positions.get(slot.seat)!} view={view} isHero={slot.seat === view.you.seat} serverNow={serverNow} onSit={onSit} />
        ))}
      </div>
    </div>
  );
}

function BottomArea({ view, pending, send, onAddChips }: { view: TableView; pending: boolean; send: Send; onAddChips: () => void }) {
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  const invite = invitePath(view.tableId);
  const [copied, setCopied] = useState(false);

  if (view.legal) {
    return <ActionBar view={view} legal={view.legal} pending={pending} onAct={(action, amount) => void send(amount === undefined ? { type: "ACTION", handNumber: view.handNumber, action } : { type: "ACTION", handNumber: view.handNumber, action, amount })} />;
  }
  return (
    <div className="status-bar">
      {!view.started && view.you.isHost && invite && (
        <div className="invite-box">
          <span>Invite friends:</span>
          <input readOnly value={location.origin + invite} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
          <button className="btn btn-secondary" onClick={() => void copyText(location.origin + invite).then(setCopied)}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
      {view.canStart && (
        <button className="btn btn-primary btn-big" disabled={pending} onClick={() => void send({ type: "START" })}>
          Start game
        </button>
      )}
      {view.you.seat === null && <p>Pick an empty seat to sit down.</p>}
      {!view.started && view.you.seat !== null && !view.canStart && <p>{view.you.isHost ? "Waiting for at least two seated players…" : "Waiting for the host to start the game…"}</p>}
      {view.started && view.status === "WAITING" && !view.canStart && <p>Waiting for more players with chips…</p>}
      {me?.status === "SITTING_OUT" && (
        <button className="btn btn-primary" disabled={pending} onClick={() => void send({ type: "SIT_IN" })}>
          Sit in
        </button>
      )}
      {me?.status === "BUSTED" && (
        <div className="rebuy">
          <span>Out of chips.</span>
          <button className="btn btn-primary" disabled={pending} onClick={onAddChips}>
            Buy in again
          </button>
        </div>
      )}
      {view.you.pendingChips > 0 && <p>+{formatChips(view.you.pendingChips)} chips will be added after this hand.</p>}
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

function BuyInDialog({ view, mode, onClose, send }: { view: TableView; mode: { kind: "sit"; seat: number } | { kind: "rebuy" }; onClose: () => void; send: Send }) {
  const suggested = Math.max(view.config.minBuyIn, view.config.bigBlind * 100);
  const [text, setText] = useState(String(mode.kind === "sit" ? suggested : view.config.minBuyIn));
  const [busy, setBusy] = useState(false);
  const error = buyInError(text, view.config.minBuyIn);
  const midHand = mode.kind === "rebuy" && view.hand !== null && view.hand.status !== "CLOSED" && view.hand.seats.some((s) => s.seat === view.you.seat);
  const submit = async () => {
    if (error) return;
    setBusy(true);
    const amount = Number(text);
    const r = await send(mode.kind === "sit" ? { type: "SIT", seat: mode.seat, buyIn: amount } : { type: "REBUY", amount });
    setBusy(false);
    if (r.type === "ACK") onClose();
  };
  const title = mode.kind === "sit" ? `Seat ${mode.seat}` : "Add chips";
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="buyin-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="buyin-title">{title}</h2>
        <label className={error ? "field field-invalid" : "field"}>
          {mode.kind === "sit" ? "Buy-in" : "Amount"} (at least {formatChips(view.config.minBuyIn)}, no maximum)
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
            {mode.kind === "sit" ? "Sit down" : "Add chips"}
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
