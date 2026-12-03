import type { HandSeatView, SeatSlot, TableView } from "@vegas/protocol";
import type { CSSProperties } from "react";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import type { Point } from "../lib/layout";
import { Card, CardBack } from "./Card";
import { TimerBar } from "./TimerBar";
import { visibleCards } from "../game/hand";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2)).toUpperCase();
}

const ACTION_TEXT: Record<string, string> = { FOLD: "Fold", CHECK: "Check", CALL: "Call", BET: "Bet", RAISE: "Raise", ALL_IN: "All-in" };

export interface SeatFx {
  cardDelay: number | undefined;
  justFolded: boolean;
  winner: boolean;
  loser: boolean;
  winDelay: number;
  winningCards: ReadonlySet<string>;
}

interface Props {
  slot: SeatSlot;
  pos: Point;
  view: TableView;
  isHero: boolean;
  fx: SeatFx;
  serverNow: () => number;
  /** Null when this viewer cannot pick a seat now (already seated, or a request is waiting). */
  onSit: ((seat: number) => void) | null;
}

export function Seat({ slot, pos, view, isHero, fx, serverNow, onSit }: Props) {
  const style = { left: `${pos.x}%`, top: `${pos.y}%`, "--win-delay": `${fx.winDelay}ms` } as CSSProperties;
  const p = slot.player;
  if (!p) {
    return (
      <div className="seat seat-empty" style={style}>
        {onSit ? (
          <button className="sit-btn" onClick={() => onSit(slot.seat)} aria-label={`Sit in seat ${slot.seat}`}>
            <span className="sit-plus" aria-hidden="true">
              +
            </span>
            Sit
          </button>
        ) : (
          <span className="seat-open" aria-label={`Seat ${slot.seat} open`}>
            {slot.seat}
          </span>
        )}
      </div>
    );
  }

  const hand = view.hand;
  const hs: HandSeatView | undefined = hand?.seats.find((s) => s.seat === slot.seat);
  const acting = view.turn?.seat === slot.seat;
  const dim = p.status === "SITTING_OUT" || !p.connected || (Boolean(hs?.folded) && !fx.justFolded);
  // One name per board (and per run): "Flush, ace high / Pair of kings" on a double board.
  const names = hand?.result?.reveals.find((r) => r.seat === slot.seat)?.handNames;
  const handName = names && names.length > 0 ? names.join(" / ") : undefined;
  const enter = hs?.shown && !isHero ? "flip" : "deal";
  const cardKey = `${view.handNumber}-${hs?.shown ? "shown" : "hidden"}`;

  let badge: string | null = null;
  if (!p.connected) badge = "Away";
  else if (p.status === "SITTING_OUT") badge = "Sitting out";
  else if (p.status === "BUSTED") badge = "Out of chips";
  else if (hs?.allIn) badge = "All-in";
  else if (hs?.lastAction) badge = ACTION_TEXT[hs.lastAction] ?? null;

  const variant = isHero ? "hero" : "opp";
  let cards = null;
  const shownAfter = hs && !isHero && !hs.cards && hs.shownCards.length > 0;
  if (hs && (!hs.folded || fx.justFolded || (isHero && hs.cards) || shownAfter)) {
    const visible = isHero ? hs.cards : visibleCards(hs);
    const label = hs.cards ? `${isHero ? "Your cards" : `${p.nickname}'s cards`}: ${cardsLabel(hs.cards)}` : shownAfter ? `${p.nickname} shows ${cardsLabel(hs.shownCards)}` : `${p.nickname} has ${hs.cardCount} cards`;
    const folded = hs.folded && !shownAfter;
    cards = (
      <div className={`hole hole-${variant} hole-${hs.cardCount}${folded ? (fx.justFolded && !isHero ? " fold-away" : " hole-folded") : ""}`} aria-label={label} key={cardKey}>
        {visible
          ? visible.map((c, i) =>
              c ? <Card key={c} card={c} variant={variant} enter={shownAfter ? "flip" : enter} delayMs={shownAfter ? 0 : (fx.cardDelay ?? 0)} win={fx.winner && fx.winningCards.has(c)} lose={fx.loser} /> : <CardBack key={`b${i}`} variant="opp" enter="deal" delayMs={0} />,
            )
          : Array.from({ length: hs.cardCount }, (_, i) => <CardBack key={i} variant="opp" enter="deal" delayMs={fx.cardDelay ?? 0} />)}
      </div>
    );
  }

  return (
    <div className={`seat${isHero ? " seat-hero" : ""}${acting ? " seat-acting" : ""}${dim ? " seat-dim" : ""}${fx.winner ? " seat-won" : ""}`} style={style}>
      {cards}
      <div className="avatar" aria-hidden="true">
        {initials(p.nickname)}
      </div>
      <div className="plate">
        <div className="plate-name">
          {p.isHost && (
            <span className="host-mark" title="Host" aria-label="Host">
              ★
            </span>
          )}
          {p.nickname}
          {isHero && <span className="sr-only"> (you)</span>}
        </div>
        <div className="plate-stack">{formatChips(hs ? hs.stack : p.stack)}</div>
        {acting && view.turn && (
          <TimerBar
            key={view.turn.timeBank ? "bank" : "normal"}
            deadline={view.turn.deadline}
            totalSec={view.turn.timeBank ? (isHero ? Math.max(1, view.you.timeBankSec) : view.config.timeBankSec) : view.config.actionTimeoutSec}
            serverNow={serverNow}
            isHero={isHero}
            bank={view.turn.timeBank}
          />
        )}
      </div>
      {isHero && view.you.handLabel && !handName && <div className="own-hand">{view.you.handLabel}</div>}
      {badge && !acting && <div className={`seat-badge${hs?.allIn ? " badge-allin" : ""}`}>{badge}</div>}
      {handName && <div className={`hand-name${fx.winner ? " hand-name-win" : ""}`}>{handName}</div>}
    </div>
  );
}
