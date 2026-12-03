import type { TableView } from "@vegas/protocol";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import { betPoint, dealerPoint, type Orientation, type Point } from "../lib/layout";
import { Card, EmptySlot } from "./Card";
import { ChipStack } from "./Effects";
import { potTotal } from "../game/pot";
import { boardRows, boardWinner, resultLines } from "../game/hand";
import { VARIANT_NAMES } from "../game/settings";

/** Pot (always visible, large), side pots and board(s) in the middle of the felt (design.md §4.6–4.7). */
export function Center({ view, boardDelays, winningCards, winDelay }: { view: TableView; boardDelays: Readonly<Record<string, number>>; winningCards: ReadonlySet<string>; winDelay: number }) {
  const hand = view.hand;
  const rows = boardRows(hand);
  const pots = hand?.pots ?? [];
  const streetBets = hand?.seats.reduce((a, s) => a + s.streetContribution, 0) ?? 0;
  const collected = pots.reduce((a, p) => a + p.amount, 0);
  const total = potTotal(hand);
  // While the ready / paused / ended card covers the middle, keep the felt clean underneath it.
  if (!hand && (!view.started || view.paused || view.ended)) return null;
  return (
    <div className={`center${rows.length > 1 ? " multi" : ""}`}>
      <div className="pot-line" aria-live="polite">
        {hand ? (
          <>
            <span className="pot" aria-label={`Pot ${total}`}>
              <span className="pot-label">Pot</span> {formatChips(total)}
            </span>
            {!hand.result && streetBets > 0 && collected > 0 && (
              <span className="pot-total" title="Already in the middle, before this street's bets">
                in the middle <strong>{formatChips(collected)}</strong>
              </span>
            )}
            {pots.length > 1 &&
              pots.slice(1).map((p, i) => (
                <span key={i} className="side-pot">
                  Side pot {i + 1} · {formatChips(p.amount)}
                </span>
              ))}
          </>
        ) : (
          <span className="pot pot-idle">
            {view.blinds.smallBlind}/{view.blinds.bigBlind} {VARIANT_NAMES[view.config.variant]}
          </span>
        )}
        {hand?.bombPot && <span className="side-pot bomb-badge">Bomb pot</span>}
      </div>
      <div className={`boards boards-${rows.length}`}>
        {rows.map((row) => {
          const rabbitStart = row.cards.length;
          const [run, board] = row.key.split("-").map(Number) as [number, number];
          const winner = rows.length > 1 ? boardWinner(view, run, board) : null;
          return (
            <div key={row.key} className="board" aria-label={row.cards.length ? `${row.label ? `${row.label}: ` : "Board: "}${cardsLabel(row.cards)}` : `${row.label || "Board"}: no cards yet`}>
              {row.label && <span className="board-label">{row.label}</span>}
              {Array.from({ length: 5 }, (_, i) => {
                const c = row.cards[i];
                if (c) return <Card key={`${view.handNumber}-${row.key}-${c}`} card={c} variant="board" enter="flip" delayMs={boardDelays[c] ?? 0} win={winningCards.has(c)} />;
                const rabbit = row.rabbit[i - rabbitStart];
                if (rabbit)
                  return (
                    <span key={`r${i}`} className="rabbit-card" title="Rabbit hunt: the card that would have come">
                      <Card card={rabbit} variant="board" enter="flip" delayMs={0} />
                    </span>
                  );
                return <EmptySlot key={`e${i}`} />;
              })}
              {winner && (
                <span className="board-winner" style={{ animationDelay: `${winDelay}ms` }}>
                  {winner}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {hand?.rabbit && <span className="rabbit-label">Rabbit hunt: these cards were not dealt</span>}
      {hand?.result && <ResultLine view={view} delay={winDelay} />}
    </div>
  );
}

function ResultLine({ view, delay }: { view: TableView; delay: number }) {
  const lines = resultLines(view);
  return (
    <div className="result" role="status" style={{ animationDelay: `${delay}ms` }}>
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}

/** Each player's current-street bet, large and in front of them, toward the pot (design.md §4.5). */
export function Bets({ view, positions, orientation }: { view: TableView; positions: ReadonlyMap<number, Point>; orientation: Orientation }) {
  const hand = view.hand;
  if (!hand) return null;
  const bp = positions.get(hand.button);
  const dealer = bp ? dealerPoint(bp, orientation, hand.button === view.you.seat) : null;
  return (
    <>
      {hand.seats
        .filter((s) => s.streetContribution > 0)
        .map((s) => {
          const p = betPoint(positions.get(s.seat)!, s.seat === view.you.seat, orientation);
          return (
            <div key={s.seat} className="bet" style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={`Bet ${s.streetContribution}`}>
              <ChipStack amount={s.streetContribution} />
              <span className="bet-amount">{formatChips(s.streetContribution)}</span>
            </div>
          );
        })}
      {dealer && (
        <div className="dealer" style={{ left: `${dealer.x}%`, top: `${dealer.y}%` }} aria-label="Dealer button">
          D
        </div>
      )}
    </>
  );
}
