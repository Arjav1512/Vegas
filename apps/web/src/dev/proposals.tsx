// Batch 2 proposal for the owner's approval (dev gallery only): the best-hand display (part 3), revision 2.
// Built from existing tokens and components; nothing here reaches the screens until approved.
//  - The ranking is a badge in the theme accent directly under your hole cards (desktop), the first thing to read.
//  - Cards in use lift and get a stronger accent ring (the spec's lifted state plus a 2 px ring 2 px out).
//  - The five cards: option A, a compact rank-and-suit text row; option B, no row (the highlight alone).
import type { ReactNode } from "react";
import { PlayingCard, Board, SuitGlyph, type CardSize } from "../ui/cards";
import "./proposals.css";

// ---------------------------------------------------------------- best hand

interface Result {
  readonly board?: string;
  readonly rank: string;
  readonly detail?: string;
  readonly five: readonly string[];
}
interface Case {
  readonly title: string;
  readonly hole: readonly string[];
  readonly board: readonly (readonly string[])[];
  readonly results: readonly Result[];
}

const CASES: readonly Case[] = [
  { title: "Hold'em, turn", hole: ["Ks", "9d"], board: [["Kh", "9c", "4d", "2s"]], results: [{ rank: "Two pair", detail: "Kings and nines", five: ["Ks", "Kh", "9d", "9c", "4d"] }] },
  { title: "Hold'em, river: 9♣ and 2♥ are not in use", hole: ["Ah", "Th"], board: [["Kh", "9c", "4h", "2h", "7h"]], results: [{ rank: "Flush", detail: "Ace high", five: ["Ah", "Kh", "Th", "7h", "4h"] }] },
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
      { board: "B1", rank: "Three of a kind", detail: "Aces", five: ["Ah", "Ad", "As", "9s", "7d"] },
      { board: "B2", rank: "Flush", detail: "King high", five: ["Kc", "Qc", "Jc", "Tc", "5c"] },
    ],
  },
];

type Mode = "text" | "none";

function Badge({ r }: { r: Result }) {
  return (
    <span className="p-bh-badge">
      {r.board && <span className="p-bh-badge__board">{r.board}</span>}
      {r.rank}
    </span>
  );
}

/** Option A: the five cards as rank and suit text, suits in their card colours. */
function FiveText({ five }: { five: readonly string[] }) {
  return (
    <span className="p-bh-text" aria-hidden="true">
      {five.map((c) => (
        <span key={c} className={c[1] === "h" || c[1] === "d" ? "p-bh-text__card is-red" : "p-bh-text__card"}>
          {c[0] === "T" ? "10" : c[0]}
          <SuitGlyph suit={c[1]!} className="p-bh-text__suit" />
        </span>
      ))}
    </span>
  );
}

function label(r: Result): string {
  return `Your best hand${r.board ? ` on board ${r.board.slice(1)}` : ""}: ${r.rank}${r.detail ? `, ${r.detail.toLowerCase()}` : ""}`;
}

function HandMock({ c, mode, phone }: { c: Case; mode: Mode; phone?: boolean | undefined }) {
  const used = new Set(c.results.flatMap((r) => r.five));
  const four = c.hole.length > 3;
  const size: CardSize = phone ? (four ? "plo-you-phone" : "you-phone") : four ? "plo-you-desktop" : "you-desktop";
  const one = c.results.length === 1 ? c.results[0]! : null;
  const cards = (
    <div className="p-bh-cards" role="group" aria-label={`Your cards: ${c.hole.join(", ")}`}>
      {c.hole.map((h) => (
        <PlayingCard key={h} card={h} size={size} state={used.has(h) ? "lifted" : undefined} lift={phone ? -6 : -10} />
      ))}
    </div>
  );
  const status = c.results.map(label).join(". ");
  const stack = <span className="p-bh-stack num">436</span>;
  const cls = ["p-bh-mock", phone ? "p-bh-mock--phone" : "p-bh-mock--desktop", four && "p-bh-mock--four"].filter(Boolean).join(" ");
  if (phone) {
    // Phone: nothing fits under the cards (the status or raise sizing starts 18 px below), so the badge leads the
    // info column beside them, above the stack. Four cards leave 108 px: no room for the text row.
    return (
      <div className={cls}>
        {cards}
        <div className="p-bh-info" role="status" aria-label={status}>
          {c.results.map((r) => (
            <Badge key={r.rank + (r.board ?? "")} r={r} />
          ))}
          {stack}
          {one && mode === "text" && !four && <FiveText five={one.five} />}
        </div>
      </div>
    );
  }
  // Desktop: one row per result directly under the cards: the badge, then the five as text (option A). Two cards keep
  // the stack and the detail line in the column beside them; four cards put the stack at the right of the first row.
  const rows = (
    <div className="p-bh-rows" role="status" aria-label={status}>
      {c.results.map((r) => (
        <span key={r.rank + (r.board ?? "")} className="p-bh-row">
          <Badge r={r} />
          {mode === "text" ? <FiveText five={r.five} /> : four && r.detail ? <span className="p-bh-detail">{r.detail}</span> : null}
        </span>
      ))}
    </div>
  );
  if (four) {
    return (
      <div className={cls}>
        {cards}
        <div className="p-bh-under">
          {rows}
          {stack}
        </div>
      </div>
    );
  }
  return (
    <div className={cls}>
      {cards}
      <div className="p-bh-info">
        {stack}
        {one?.detail && <span className="p-bh-detail">{one.detail}</span>}
      </div>
      {rows}
    </div>
  );
}

function CaseView({ c, phone }: { c: Case; phone?: boolean | undefined }) {
  const used = new Set(c.results.flatMap((r) => r.five));
  const double = c.board.length > 1;
  return (
    <div className="p-bh-case">
      <p className="p-bh-street">{c.title}</p>
      <div className={phone ? "p-bh-felt p-bh-felt--phone" : "p-bh-felt"}>
        <Board
          phone={phone}
          rows={c.board.map((b, i) => ({
            label: `Board ${i + 1}`,
            tag: `B${i + 1}`,
            cards: [...b],
            states: Object.fromEntries(b.map((card, k) => [k, used.has(card) ? "lifted" : undefined]).filter(([, v]) => v)) as Record<number, "lifted">,
          }))}
        />
      </div>
      <div className={phone ? "p-bh-options p-bh-options--phone" : "p-bh-options"}>
        <div>
          <p className="p-bh-option">A · with the five as text</p>
          <HandMock c={c} mode="text" phone={phone} />
        </div>
        <div>
          <p className="p-bh-option">B · highlight only</p>
          <HandMock c={c} mode="none" phone={phone} />
        </div>
      </div>
      {double && phone && <p className="p-bh-note">Phone, two boards: the board tags (B1, B2) match the badges.</p>}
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
