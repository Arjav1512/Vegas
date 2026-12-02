import type { HandSeatView, SeatSlot, TableView } from "@vegas/protocol";
import { cardsLabel } from "../lib/cards";
import { formatChips } from "../lib/amount";
import type { Point } from "../lib/layout";
import { Card, CardBack } from "./Card";
import { TimerBar } from "./TimerBar";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2)).toUpperCase();
}

const ACTION_TEXT: Record<string, string> = { FOLD: "Fold", CHECK: "Check", CALL: "Call", BET: "Bet", RAISE: "Raise", ALL_IN: "All-in" };

interface Props {
  slot: SeatSlot;
  pos: Point;
  view: TableView;
  isHero: boolean;
  serverNow: () => number;
  onSit: (seat: number) => void;
}

export function Seat({ slot, pos, view, isHero, serverNow, onSit }: Props) {
  const style = { left: `${pos.x}%`, top: `${pos.y}%` };
  const p = slot.player;
  if (!p) {
    const canSit = view.you.seat === null;
    return (
      <div className="seat seat-empty" style={style}>
        {canSit ? (
          <button className="sit-btn" onClick={() => onSit(slot.seat)} aria-label={`Sit in seat ${slot.seat}`}>
            Sit here
          </button>
        ) : (
          <span className="seat-open" aria-label={`Seat ${slot.seat} open`} />
        )}
      </div>
    );
  }

  const hand = view.hand;
  const hs: HandSeatView | undefined = hand?.seats.find((s) => s.seat === slot.seat);
  const acting = view.turn?.seat === slot.seat;
  const dim = Boolean(hs?.folded) || p.status === "SITTING_OUT" || !p.connected;
  const winnings = hand?.result?.pots.flatMap((pot) => pot.portions.flatMap((q) => q.shares)).filter((sh) => sh.seat === slot.seat).reduce((a, sh) => a + sh.amount, 0) ?? 0;
  const handName = hand?.result?.reveals.find((r) => r.seat === slot.seat)?.handNames[0];
  const winningSeat = winnings > 0;
  const cardSize = isHero ? "lg" : "sm";

  let badge: string | null = null;
  if (!p.connected) badge = "Away";
  else if (p.status === "SITTING_OUT") badge = "Sitting out";
  else if (p.status === "BUSTED") badge = "Out of chips";
  else if (hs?.allIn) badge = "All-in";
  else if (hs?.lastAction) badge = ACTION_TEXT[hs.lastAction] ?? null;

  return (
    <div className={`seat${isHero ? " seat-hero" : ""}${acting ? " seat-acting" : ""}${dim ? " seat-dim" : ""}${winningSeat ? " seat-won" : ""}`} style={style}>
      {hs && !hs.folded && (
        <div className={`hole hole-${cardSize}`} aria-label={hs.cards ? `${isHero ? "Your cards" : `${p.nickname}'s cards`}: ${cardsLabel(hs.cards)}` : `${p.nickname} has ${hs.cardCount} cards`}>
          {hs.cards ? hs.cards.map((c) => <Card key={c} card={c} size={cardSize} />) : Array.from({ length: hs.cardCount }, (_, i) => <CardBack key={i} size="sm" />)}
        </div>
      )}
      {hs?.folded && isHero && hs.cards && (
        <div className="hole hole-lg hole-folded" aria-label={`Your folded cards: ${cardsLabel(hs.cards)}`}>
          {hs.cards.map((c) => (
            <Card key={c} card={c} size="lg" />
          ))}
        </div>
      )}
      <div className="avatar" aria-hidden="true">
        {initials(p.nickname)}
      </div>
      <div className="plate">
        <div className="plate-name">
          {p.isHost && <span className="host-mark" title="Host" aria-label="Host">★</span>}
          {p.nickname}
          {isHero && <span className="sr-only"> (you)</span>}
        </div>
        <div className="plate-stack">{formatChips(hs ? hs.stack : p.stack)}</div>
        {badge && <div className="plate-badge">{badge}</div>}
        {acting && view.turn && <TimerBar deadline={view.turn.deadline} totalSec={view.config.actionTimeoutSec} serverNow={serverNow} />}
      </div>
      {winningSeat && <div className="won-chip">+{formatChips(winnings)}</div>}
      {handName && <div className="hand-name">{handName}</div>}
    </div>
  );
}
