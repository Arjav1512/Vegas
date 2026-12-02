import { cardLabel, rankText, suitName, suitSymbol } from "../lib/cards";

export function Card({ card, size = "md", highlight = false }: { card: string; size?: "sm" | "md" | "lg"; highlight?: boolean }) {
  return (
    <span className={`card card-${size} suit-${suitName(card)}${highlight ? " card-win" : ""}`} role="img" aria-label={cardLabel(card)}>
      <span className="card-rank" aria-hidden="true">
        {rankText(card)}
      </span>
      <span className="card-suit" aria-hidden="true">
        {suitSymbol(card)}
      </span>
    </span>
  );
}

export function CardBack({ size = "sm" }: { size?: "sm" | "md" | "lg" }) {
  return <span className={`card card-${size} card-back`} role="img" aria-label="Card, face down" />;
}

export function EmptySlot() {
  return <span className="card card-md card-empty" aria-hidden="true" />;
}
