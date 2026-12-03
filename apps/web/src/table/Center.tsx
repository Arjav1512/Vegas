import type { TableView } from "@vegas/protocol";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import { betPoint, dealerPoint, type Orientation, type Point } from "../lib/layout";
import { Card, EmptySlot } from "./Card";
import { ChipStack } from "./Effects";
import { potTotal } from "../game/pot";

/** Pot (always visible, large), side pots and board(s) in the middle of the felt (design.md §4.6–4.7). */
export function Center({ view, boardDelays, winningCards, winDelay }: { view: TableView; boardDelays: Readonly<Record<string, number>>; winningCards: ReadonlySet<string>; winDelay: number }) {
  const hand = view.hand;
  const boards = hand?.boards.length ? hand.boards : [[]];
  const pots = hand?.pots ?? [];
  const streetBets = hand?.seats.reduce((a, s) => a + s.streetContribution, 0) ?? 0;
  const collected = pots.reduce((a, p) => a + p.amount, 0);
  const total = potTotal(hand);
  // While the ready / paused / ended card covers the middle, keep the felt clean underneath it.
  if (!hand && (!view.started || view.paused || view.ended)) return null;
  return (
    <div className="center">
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
            {view.config.smallBlind}/{view.config.bigBlind} No-Limit Hold'em
          </span>
        )}
      </div>
      {boards.map((board, b) => (
        <div key={b} className="board" aria-label={board.length ? `${boards.length > 1 ? `Board ${b + 1}: ` : "Board: "}${cardsLabel(board)}` : "Board: no cards yet"}>
          {boards.length > 1 && <span className="board-label">Board {b + 1}</span>}
          {Array.from({ length: 5 }, (_, i) =>
            board[i] ? <Card key={`${view.handNumber}-${board[i]}`} card={board[i]!} variant="board" enter="flip" delayMs={boardDelays[board[i]!] ?? 0} win={winningCards.has(board[i]!)} /> : <EmptySlot key={`e${i}`} />,
          )}
        </div>
      ))}
      {hand?.result && <ResultLine view={view} delay={winDelay} />}
    </div>
  );
}

function ResultLine({ view, delay }: { view: TableView; delay: number }) {
  const r = view.hand!.result!;
  const names = new Map(view.seats.filter((s) => s.player).map((s) => [s.seat, s.player!.nickname]));
  const lines = r.pots.flatMap((p) =>
    p.portions.map((q) => {
      const who = q.winners.map((w) => names.get(w) ?? `Seat ${w}`).join(" and ");
      const what = r.endedBy === "SHOWDOWN" && q.handName ? ` with ${q.handName.toLowerCase()}` : "";
      const label = r.pots.length > 1 ? (p.index === 0 ? "main pot" : `side pot ${p.index}`) : "the pot";
      return `${who} ${q.winners.length > 1 ? "split" : "wins"} ${label} (${formatChips(q.amount)})${what}`;
    }),
  );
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
