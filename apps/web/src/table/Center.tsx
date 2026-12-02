import type { TableView } from "@vegas/protocol";
import { formatChips } from "../lib/amount";
import { cardsLabel } from "../lib/cards";
import { towardCenter, type Point } from "../lib/layout";
import { Card, EmptySlot } from "./Card";

/** Pot, side pots and board(s) in the middle of the felt (design.md §4.6–4.7). */
export function Center({ view }: { view: TableView }) {
  const hand = view.hand;
  const boards = hand?.boards.length ? hand.boards : [[]];
  const pots = hand?.pots ?? [];
  const streetBets = hand?.seats.reduce((a, s) => a + s.streetContribution, 0) ?? 0;
  const collected = pots.reduce((a, p) => a + p.amount, 0);
  return (
    <div className="center">
      <div className="pot-line" aria-live="polite">
        {hand ? (
          <>
            <span className="pot">Pot {formatChips(collected + streetBets)}</span>
            {pots.length > 1 && pots.slice(1).map((p, i) => <span key={i} className="side-pot">Side pot {i + 1} · {formatChips(p.amount)}</span>)}
          </>
        ) : (
          <span className="pot pot-idle">{view.config.smallBlind}/{view.config.bigBlind} No-Limit Hold'em</span>
        )}
      </div>
      {boards.map((board, b) => (
        <div key={b} className="board" aria-label={board.length ? `${boards.length > 1 ? `Board ${b + 1}: ` : "Board: "}${cardsLabel(board)}` : "Board: no cards yet"}>
          {boards.length > 1 && <span className="board-label">Board {b + 1}</span>}
          {Array.from({ length: 5 }, (_, i) => (board[i] ? <Card key={board[i]} card={board[i]!} /> : <EmptySlot key={`e${i}`} />))}
        </div>
      ))}
      {hand?.result && <ResultLine view={view} />}
    </div>
  );
}

function ResultLine({ view }: { view: TableView }) {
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
    <div className="result" role="status">
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}

/** Each player's current-street bet, part way toward the pot (design.md §4.5). */
export function Bets({ view, positions }: { view: TableView; positions: Map<number, Point> }) {
  const hand = view.hand;
  if (!hand) return null;
  return (
    <>
      {hand.seats
        .filter((s) => s.streetContribution > 0)
        .map((s) => {
          // The hero's larger cards sit above their seat, so their bet goes further in to stay visible.
          const p = towardCenter(positions.get(s.seat)!, s.seat === view.you.seat ? 0.56 : 0.34);
          return (
            <div key={s.seat} className="bet" style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={`Bet ${s.streetContribution}`}>
              <span className="chips" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="bet-amount">{formatChips(s.streetContribution)}</span>
            </div>
          );
        })}
      {(() => {
        const bp = positions.get(hand.button);
        if (!bp) return null;
        const d = towardCenter(bp, 0.2);
        return (
          <div className="dealer" style={{ left: `calc(${d.x}% + 26px)`, top: `${d.y}%` }} aria-label="Dealer button">
            D
          </div>
        );
      })()}
    </>
  );
}
