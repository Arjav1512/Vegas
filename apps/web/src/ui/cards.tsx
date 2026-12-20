// Counter cards and chips: Playing card, Card backs, Board, Dealer button, Bet chip, Chips to winner.
// Specs: docs/design-system/components/{playing-card,card-back,board,dealer-button,bet-chip,chip-trail}.md.
import type { CSSProperties, ReactNode } from "react";
import { cardLabel, cardsLabel, rankText } from "../lib/cards";
import { cx } from "./controls";
import { HandText } from "./HandText";
import { Icon } from "./Icon";
import "./cards.css";

// ---------------------------------------------------------------- Suit glyphs

/**
 * Original suit shapes (24x24), drawn as SVG so cards look the same on every platform: the text glyphs ♠♥♦♣ fall back to
 * different system fonts on macOS and Linux. Each fills about 72% of the em, like the reference cards.
 */
const SUIT_PATHS: Record<string, string> = {
  h: "M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 4.5 6.6 4.5c2.2 0 3.7 1.3 5.4 3.3 1.7-2 3.2-3.3 5.4-3.3 3.7 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z",
  d: "M12 2.5l7.2 9.5-7.2 9.5-7.2-9.5z",
  s: "M12 2.5c-2.6 3.4-8.5 7-8.5 11 0 2.6 2 4.4 4.3 4.4 1.4 0 2.6-.6 3.3-1.6-.2 1.9-1 3.4-2.4 4.7h6.6c-1.4-1.3-2.2-2.8-2.4-4.7.7 1 1.9 1.6 3.3 1.6 2.3 0 4.3-1.8 4.3-4.4 0-4-5.9-7.6-8.5-11z",
  c: "M12 3a3.6 3.6 0 0 0-3.4 4.8 3.6 3.6 0 1 0 1.3 6.8c.6-.2 1.2-.5 1.6-1-.2 2.1-1 3.9-2.5 5.4h6c-1.5-1.5-2.3-3.3-2.5-5.4.4.5 1 .8 1.6 1a3.6 3.6 0 1 0 1.3-6.8A3.6 3.6 0 0 0 12 3z",
};

export function SuitGlyph({ suit, className }: { readonly suit: string; readonly className?: string | undefined }) {
  return (
    <svg className={cx("c-suit", className)} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={SUIT_PATHS[suit] ?? SUIT_PATHS.s} fill="currentColor" />
    </svg>
  );
}

// ---------------------------------------------------------------- Playing card

/** Exact sizes from playing-card.md and foundations §2 card-rank-* (w, h, rank, rank line, suit, pip, padding, radius). */
const CARD_SIZES = {
  "you-desktop": { w: 104, h: 146, rank: 38, line: 34, suit: 25, pip: 50, pad: "10px 11px", r: 10 },
  "board-desktop": { w: 84, h: 118, rank: 30, line: 27, suit: 20, pip: 40, pad: "8px 9px", r: 9 },
  "board-double-desktop": { w: 72, h: 100, rank: 26, line: 23, suit: 17, pip: 32, pad: "7px 8px", r: 8 },
  // Three cards (Pineapple) fill the hand column, with the stack and the hand label under them.
  "pineapple-you-desktop": { w: 92, h: 129, rank: 34, line: 30, suit: 22, pip: 44, pad: "9px 10px", r: 9 },
  // SPEC-GAP: padding for the PLO desktop card is not given; uses the board-desktop padding.
  "plo-you-desktop": { w: 80, h: 112, rank: 30, line: 27, suit: 20, pip: 38, pad: "8px 9px", r: 9 },
  "you-phone": { w: 64, h: 90, rank: 24, line: 21, suit: 16, pip: 30, pad: "6px 7px", r: 7 },
  "board-phone": { w: 60, h: 86, rank: 22, line: 19, suit: 15, pip: 28, pad: "6px 7px", r: 7 },
  "plo-you-phone": { w: 54, h: 76, rank: 20, line: 18, suit: 14, pip: 24, pad: "5px 6px", r: 7 },
} as const;

/** Mini cards: rank + suit centred, no pip. */
const MINI_SIZES = {
  "seat-show-desktop": { w: 60, h: 84, font: 32, r: 7 },
  "seat-show-4-desktop": { w: 52, h: 84, font: 32, r: 7 },
  "seat-show-phone": { w: 43, h: 54, font: 32, r: 5 },
  "seat-show-3-phone": { w: 28, h: 54, font: 27, r: 5 },
  // Two by two: rank and suit side by side.
  "seat-show-4-phone": { w: 43, h: 26, font: 25, r: 4 },
  "jackpot-desktop": { w: 44, h: 62, font: 20, r: 6 },
  // SPEC-GAP: font sizes and radii for the verify-grid minis are not given; scaled from the seat minis.
  "verify-desktop": { w: 40, h: 54, font: 18, r: 5 },
  "verify-phone": { w: 24, h: 34, font: 13, r: 4 },
  // H9 phone jackpot rows draw the cards at 32 x 48 (scaled size; font and radius scaled from the seat minis).
  "jackpot-phone": { w: 32, h: 48, font: 17, r: 5 },
} as const;

export type CardSize = keyof typeof CARD_SIZES;
export type MiniSize = keyof typeof MINI_SIZES | "board-double-phone";
export type CardState = "lifted" | "used" | "unused" | "rabbit" | "discard" | "folded" | "dealt" | "burn" | "best";

export interface PlayingCardProps {
  readonly card: string;
  readonly size?: CardSize | undefined;
  readonly mini?: MiniSize | undefined;
  readonly state?: CardState | undefined;
  /** Lift distance for the lifted state: −12 board, −10 console, −8 seat/phone. */
  readonly lift?: number | undefined;
  /** Large index preference (rank 0.373 x height, suit stacked, no pip). Defaults to the root preference. */
  readonly largeIndex?: boolean | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

export function PlayingCard({ card, size = "board-desktop", mini, state, lift, largeIndex, className, style }: PlayingCardProps) {
  const suit = card[1] ?? "s";
  const label = cardLabel(card) + (state === "rabbit" ? ", rabbit card" : state === "discard" ? ", selected to discard" : "");
  if (mini === "board-double-phone") {
    return (
      <div className={cx("c-card", "c-card--double-phone", state && `is-${state}`, className)} data-suit={suit} data-card={card} role="img" aria-label={label} style={style}>
        <span className="c-card__rank">{rankText(card)}</span>
        <SuitGlyph suit={suit} className="c-card__suit" />
        <span className="c-card__cover" aria-hidden="true" />
      </div>
    );
  }
  if (mini) {
    const m = MINI_SIZES[mini];
    return (
      <div
        className={cx("c-card", "c-card--mini", mini === "seat-show-4-phone" && "c-card--side", mini === "seat-show-3-phone" && "c-card--slim", state && `is-${state}`, className)}
        data-suit={suit}
        data-card={card}
        role="img"
        aria-label={label}
        style={{ "--w": `${m.w}px`, "--h": `${m.h}px`, "--font": `${m.font}px`, "--r": `${m.r}px`, ...(lift ? { "--lift": `${lift}px` } : {}), ...style } as CSSProperties}
      >
        <span className="c-card__rank">{rankText(card)}</span>
        <SuitGlyph suit={suit} className="c-card__suit" />
        <span className="c-card__cover" aria-hidden="true" />
      </div>
    );
  }
  const z = CARD_SIZES[size];
  const vars = {
    "--w": `${z.w}px`,
    "--h": `${z.h}px`,
    "--rank": `${z.rank}px`,
    "--rank-line": `${z.line}px`,
    "--suit": `${z.suit}px`,
    "--pip": `${z.pip}px`,
    "--pad": z.pad,
    "--r": `${z.r}px`,
    "--large-rank": `${Math.round(z.h * 0.373)}px`,
    "--large-suit": `${Math.round(z.h * 0.288)}px`,
    ...(lift ? { "--lift": `${lift}px` } : {}),
    ...style,
  } as CSSProperties;
  return (
    <div
      className={cx("c-card", state && `is-${state}`, largeIndex === true && "is-large", largeIndex === false && "no-large", className)}
      data-suit={suit}
      data-card={card}
      role="img"
      aria-label={label}
      style={vars}
    >
      <span className="c-card__index">
        <span className="c-card__rank">{rankText(card)}</span>
        <SuitGlyph suit={suit} className="c-card__suit" />
      </span>
      <SuitGlyph suit={suit} className="c-card__pip" />
      {state === "discard" && (
        <span className="c-card__discard" aria-hidden="true">
          ✕ Discard
        </span>
      )}
      <span className="c-card__cover" aria-hidden="true" />
    </div>
  );
}

/** Empty board slot: 1px dashed slotBorder, same size and radius as the card it stands for. */
export function CardSlot({ size = "board-desktop" }: { readonly size?: CardSize | "board-double-phone" | undefined }) {
  const z = size === "board-double-phone" ? { w: 53, h: 60, r: 7 } : CARD_SIZES[size];
  return <div className="c-slot" aria-hidden="true" style={{ "--w": `${z.w}px`, "--h": `${z.h}px`, "--r": `${z.r}px` } as CSSProperties} />;
}

// ---------------------------------------------------------------- Card backs

const BACK_FANS: Record<"desktop" | "phone", Record<number, Array<[number, number, number]>>> = {
  // [right, top, rotate°] relative to the avatar (card-back.md).
  desktop: {
    2: [
      [-14, 26, -8],
      [-22, 28, 8],
    ],
    3: [
      [-10, 26, -10],
      [-17, 27, 0],
      [-24, 28, 10],
    ],
    4: [
      [-8, 26, -12],
      [-14, 27, -4],
      [-20, 27, 4],
      [-26, 28, 12],
    ],
  },
  phone: {
    2: [
      [-12, 9, -8],
      [-18, 10, 8],
    ],
    // SPEC-GAP: phone fans for 3 and 4 backs are not given; desktop offsets scaled to the phone back size.
    3: [
      [-10, 9, -10],
      [-14, 9, 0],
      [-18, 10, 10],
    ],
    4: [
      [-9, 9, -12],
      [-12, 9, -4],
      [-15, 9, 4],
      [-18, 10, 12],
    ],
  },
};

export function CardBacks({ count, phone }: { readonly count: number; readonly phone?: boolean | undefined }) {
  const fan = BACK_FANS[phone ? "phone" : "desktop"][Math.min(4, Math.max(2, count))] ?? [];
  return (
    <span className={cx("c-backs", phone && "c-backs--phone")} aria-hidden="true">
      {fan.map(([right, top, rot], i) => (
        <span key={i} className="c-back" data-testid="card-back" style={{ right, top, transform: `rotate(${rot}deg)` }} />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- Board

export interface BoardRow {
  readonly cards: readonly string[];
  /** Per-card state by index (lifted / used / unused / rabbit). */
  readonly states?: Readonly<Record<number, CardState>> | undefined;
  /** Double boards: overline label ("BOARD 1", "RUN 2") and winner line on desktop; tag ("B1", "R2") on phone. */
  readonly label?: string | undefined;
  readonly tag?: string | undefined;
  readonly winner?: string | undefined;
}

export interface BoardProps {
  readonly rows: readonly BoardRow[];
  readonly phone?: boolean | undefined;
  /** Show the 'Rabbit' label (rabbit hunt). */
  readonly rabbit?: boolean | undefined;
  readonly className?: string | undefined;
}

export function Board({ rows, phone, rabbit, className }: BoardProps) {
  const double = rows.length > 1;
  const size: CardSize = double ? "board-double-desktop" : phone ? "board-phone" : "board-desktop";
  const all = rows.flatMap((r) => r.cards);
  return (
    <div className={cx("c-board", double && "c-board--double", phone && "c-board--phone", className)} role="group" aria-label={`Board: ${all.length ? cardsLabel(all) : "no cards yet"}`}>
      {rows.map((row, ri) => (
        <div className="c-board__row" key={ri} role={double ? "group" : undefined} aria-label={double ? `${row.label}: ${row.cards.length ? cardsLabel(row.cards) : "no cards yet"}` : undefined}>
          {double && !phone && (
            <span className="c-board__label">
              <span className="c-board__overline">{row.label}</span>
              {row.winner && (
                <span className="c-board__winner" data-testid="board-winner">
                  <HandText text={row.winner} />
                </span>
              )}
            </span>
          )}
          {double && phone && <span className="c-board__tag">{row.tag}</span>}
          <span className="c-board__cards">
            {(() => {
              const cell = (i: number) => {
                const c = row.cards[i];
                const st = row.states?.[i];
                if (!c) return <CardSlot key={i} size={double && phone ? "board-double-phone" : size} />;
                const s = double && st === "lifted" ? "used" : st;
                return double && phone ? (
                  <PlayingCard key={i} card={c} mini="board-double-phone" state={s} />
                ) : (
                  <PlayingCard key={i} card={c} size={size} state={s} lift={phone ? -8 : -12} />
                );
              };
              const idx = [0, 1, 2, 3, 4];
              const first = rabbit && !double ? idx.find((i) => row.states?.[i] === "rabbit") : undefined;
              if (first === undefined) return idx.map(cell);
              // H5: the Rabbit label is centred over (desktop) or under (phone) the rabbit cards.
              return (
                <>
                  {idx.slice(0, first).map(cell)}
                  <span className={cx("c-board__rabbit-group", phone && "c-board__rabbit-group--phone")}>
                    {idx.slice(first).map(cell)}
                    <RabbitLabel />
                  </span>
                </>
              );
            })()}
          </span>
        </div>
      ))}
    </div>
  );
}

function RabbitLabel() {
  return (
    <span className="c-board__rabbit" data-testid="rabbit-label">
      <Icon name="eye" size={14} />
      Rabbit
    </span>
  );
}

// ---------------------------------------------------------------- Dealer button, bet chip, chip trail

export function DealerButton({ phone, className, style }: { readonly phone?: boolean | undefined; readonly className?: string | undefined; readonly style?: CSSProperties | undefined }) {
  return (
    <span className={cx("c-dealer", phone && "c-dealer--phone", className)} style={style} aria-hidden="true">
      D
    </span>
  );
}

export function ChipGlyph({ size = 20 }: { readonly size?: number }) {
  return (
    <svg className="c-chip-glyph" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="8" className="c-chip-glyph__disc" />
      <circle cx="10" cy="10" r="5.5" className="c-chip-glyph__ring" />
    </svg>
  );
}

/** Three chips stacked, seen from the side, in the theme's colour (bet-chip.md, option B; owner, 2026-12-20). */
function ChipStack() {
  return (
    <svg className="c-chip-stack" viewBox="0 0 26 24" aria-hidden="true" focusable="false">
      {[15, 9, 3].map((y) => (
        <g key={y}>
          <path d={`M2 ${y + 2.5}v3.5c0 1.9 4.9 3 11 3s11-1.1 11-3V${y + 2.5}z`} className="c-chip-stack__side" />
          <path d={`M7.5 ${y + 5}v3.3M13 ${y + 5.4}v3.4M18.5 ${y + 5}v3.3`} className="c-chip-stack__notch" />
          <ellipse cx="13" cy={y + 2} rx="11" ry="2.9" className="c-chip-stack__top" />
        </g>
      ))}
    </svg>
  );
}

export function BetChip({ amount, phone, className, style }: { readonly amount: ReactNode; readonly phone?: boolean | undefined; readonly className?: string | undefined; readonly style?: CSSProperties | undefined }) {
  return (
    <span className={cx("c-bet", phone && "c-bet--phone", className)} style={style}>
      <ChipStack />
      <span className="c-bet__amount num">{amount}</span>
    </span>
  );
}

/**
 * Chips to winner: three chips along the pot → winner line. Static frame shows ghosts at 30% (.18), 50% (.42) and the
 * lead at 70%; animated, the three run the whole line 40 ms apart (420 ms, standard).
 */
export function ChipTrail({ from, to, phone, animate }: { readonly from: readonly [number, number]; readonly to: readonly [number, number]; readonly phone?: boolean | undefined; readonly animate?: boolean | undefined }) {
  const size = phone ? 20 : 24;
  const stops: Array<[number, number]> = [
    [0.3, 0.18],
    [0.5, 0.42],
    [0.7, 1],
  ];
  return (
    <span className={cx("c-trail", animate && "is-animated")} aria-hidden="true">
      {stops.map(([t, o], i) => (
        <span
          key={i}
          className="c-trail__chip"
          style={
            {
              left: from[0] + (to[0] - from[0]) * t - size / 2,
              top: from[1] + (to[1] - from[1]) * t - size / 2,
              opacity: animate ? undefined : o,
              "--dx": `${(to[0] - from[0]) * (1 - t)}px`,
              "--dy": `${(to[1] - from[1]) * (1 - t)}px`,
              "--sx": `${(from[0] - to[0]) * t}px`,
              "--sy": `${(from[1] - to[1]) * t}px`,
              "--delay": `calc(${i} * var(--stagger-chip) * var(--motion-speed))`,
            } as CSSProperties
          }
        >
          <ChipGlyph size={size} />
        </span>
      ))}
    </span>
  );
}
