import type { CSSProperties } from "react";
import { cardLabel, rankText, suitName, suitSymbol } from "../lib/cards";

export type CardVariant = "hero" | "opp" | "board" | "mini";

interface FaceProps {
  card: string;
  variant: CardVariant;
  /** Part of a winning hand: glows. */
  win?: boolean;
  /** Shown but lost: dimmed. */
  lose?: boolean;
  /** "deal" pops in, "flip" turns over; both start after delayMs. */
  enter?: "deal" | "flip" | null;
  delayMs?: number;
}

export function Card({ card, variant, win = false, lose = false, enter = null, delayMs = 0 }: FaceProps) {
  const cls = ["card", `card-${variant}`, `suit-${suitName(card)}`, win && "card-win", lose && "card-lose", enter && `enter-${enter}`].filter(Boolean).join(" ");
  const style = enter ? ({ "--delay": `${delayMs}ms` } as CSSProperties) : undefined;
  return (
    <span className={cls} style={style} role="img" aria-label={cardLabel(card)}>
      <span className="card-corner" aria-hidden="true">
        <span className="card-rank">{rankText(card)}</span>
        <span className="card-suit-small">{suitSymbol(card)}</span>
      </span>
      <span className="card-pip" aria-hidden="true">
        {suitSymbol(card)}
      </span>
    </span>
  );
}

/** Original Vegas card back (classic red): lattice, gold frame and "V" medallion, drawn in CSS (design.md §8.4). */
export function CardBack({ variant, enter = null, delayMs = 0, className = "" }: { variant: CardVariant; enter?: "deal" | null; delayMs?: number; className?: string }) {
  const style = enter ? ({ "--delay": `${delayMs}ms` } as CSSProperties) : undefined;
  return <span className={`card card-${variant} card-back ${enter ? `enter-${enter}` : ""} ${className}`} style={style} role="img" aria-label="Card, face down" />;
}

export function EmptySlot() {
  return <span className="card card-board card-empty" aria-hidden="true" />;
}
