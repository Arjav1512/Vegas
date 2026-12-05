// Batch 2 proposal for the owner's approval (dev gallery only): the best-hand display (part 3). Built from existing
// tokens and components; nothing here reaches the screens until approved.
import type { ReactNode } from "react";
import { PlayingCard, Board, type CardSize } from "../ui/cards";
import "./proposals.css";

// ---------------------------------------------------------------- best hand

interface Case {
  readonly title: string;
  readonly hole: readonly string[];
  readonly board: readonly (readonly string[])[];
  readonly results: readonly { board?: string; rank: string; detail?: string; five: readonly string[] }[];
}

const CASES: readonly Case[] = [
  { title: "Hold'em, turn", hole: ["Ks", "9d"], board: [["Kh", "9c", "4d", "2s"]], results: [{ rank: "Two pair", detail: "Kings and nines, four kicker", five: ["Ks", "Kh", "9d", "9c", "4d"] }] },
  { title: "Hold'em, river", hole: ["Ah", "Th"], board: [["Kh", "9c", "4h", "2h", "7h"]], results: [{ rank: "Flush", detail: "Ace high", five: ["Ah", "Kh", "Th", "7h", "4h"] }] },
  { title: "Pot-limit Omaha: exactly two from your hand, three from the board", hole: ["Ah", "Kh", "Qs", "Jd"], board: [["Th", "9h", "4h", "2c", "7s"]], results: [{ rank: "Flush", detail: "Ace high", five: ["Ah", "Kh", "Th", "9h", "4h"] }] },
  { title: "Pineapple, after the discard", hole: ["Qd", "Qc"], board: [["Qh", "8s", "8d"]], results: [{ rank: "Full house", detail: "Queens full of eights", five: ["Qd", "Qc", "Qh", "8s", "8d"] }] },
  {
    title: "Double board PLO: one result per board",
    hole: ["Ah", "Ad", "Kc", "Qc"],
    board: [
      ["As", "7d", "2h", "9s", "3c"],
      ["Jc", "Tc", "5c", "5d", "8h"],
    ],
    results: [
      { board: "Board 1", rank: "Three of a kind", detail: "Aces", five: ["Ah", "Ad", "As", "9s", "7d"] },
      { board: "Board 2", rank: "Flush", detail: "King high", five: ["Kc", "Qc", "Jc", "Tc", "5c"] },
    ],
  },
];

function BestHandInfo({ r, phone }: { r: Case["results"][number]; phone?: boolean | undefined }) {
  return (
    <div className="p-bh-info" aria-label={`Your best hand${r.board ? ` on ${r.board}` : ""}: ${r.rank}${r.detail ? `, ${r.detail}` : ""}`}>
      {r.board && <span className="p-bh-boardlabel">{r.board}</span>}
      <span className="p-bh-rank">{r.rank}</span>
      {r.detail && <span className="p-bh-detail">{r.detail}</span>}
      <span className="p-bh-five" aria-hidden="true">
        {r.five.map((c) => (
          <PlayingCard key={c} card={c} mini={phone ? "seat-show-4-phone" : "seat-show-phone"} />
        ))}
      </span>
    </div>
  );
}

function CaseView({ c, phone }: { c: Case; phone?: boolean | undefined }) {
  const used = new Set(c.results.flatMap((r) => r.five));
  const four = c.hole.length > 3;
  const size: CardSize = phone ? (four ? "plo-you-phone" : "you-phone") : four ? "plo-you-desktop" : "you-desktop";
  const double = c.board.length > 1;
  return (
    <div className={phone ? "p-bh-case p-bh-case--phone" : "p-bh-case"}>
      <div className="p-bh-hand">
        <div className="p-bh-cards" role="group" aria-label={`Your cards: ${c.hole.join(", ")}`}>
          {c.hole.map((h) => (
            <PlayingCard key={h} card={h} size={size} state={used.has(h) ? "used" : undefined} />
          ))}
        </div>
        {!four && (
          <div className="p-bh-info">
            <span className="p-bh-stack num">436</span>
            {c.results.map((r) => (
              <BestHandInfo key={r.rank + (r.board ?? "")} r={r} phone={phone} />
            ))}
          </div>
        )}
      </div>
      <div className="p-bh-board">
        <span className="p-bh-street">{c.title}</span>
        <Board
          phone={phone && !double}
          rows={c.board.map((b, i) => ({
            label: `Board ${i + 1}`,
            cards: [...b],
            states: Object.fromEntries(b.map((card, k) => [k, used.has(card) ? "used" : undefined]).filter(([, v]) => v)) as Record<number, "used">,
          }))}
        />
        {four && (
          <div className="p-bh-boards">
            {c.results.map((r) => (
              <BestHandInfo key={r.rank + (r.board ?? "")} r={r} phone={phone} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BestHandProposal({ phone }: { phone?: boolean | undefined }): ReactNode {
  return (
    <div className="p-bh-grid">
      {CASES.map((c) => (
        <CaseView key={c.title} c={c} phone={phone} />
      ))}
    </div>
  );
}
