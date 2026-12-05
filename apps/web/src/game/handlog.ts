// Hand log model (docs/design-system/screens/P10HandLogOn.md, P10HandLogOff.md): pure. The live log arrives as public
// text lines per hand (only while the host has it on); finished hands are always listed, from the ledger's hand
// results, with the board when the live log had it. Never hole cards (the server's lines are public only).
import type { Cue, LedgerView, LogLine, TableView } from "@vegas/protocol";

export interface LogStreet {
  /** "Preflop", "Flop", "Turn", "River" (or "Flop (board 2)"). */
  readonly name: string;
  /** "K♥ 9♠ 4♦" for the street's cards; empty before the flop. */
  readonly cards: string;
  readonly lines: readonly string[];
}

export interface LogHand {
  readonly handNumber: number;
  /** "Hand 48 (NLHE): Ollie has the button" → "NLHE · Ollie dealer". */
  readonly header: string;
  readonly streets: readonly LogStreet[];
  /** The board as the last street lines left it ("K♥ 9♠ 4♦ 7♥ 2♣"). */
  readonly board: string;
}

const STREET = /^(Flop|Turn|River|Board)(?: \(([^)]*)\))?: (.*)$/;

/** Live-log lines grouped by hand (oldest first), each split into streets. */
export function logHands(lines: readonly LogLine[]): LogHand[] {
  const byHand = new Map<number, LogLine[]>();
  for (const l of lines) byHand.set(l.handNumber, [...(byHand.get(l.handNumber) ?? []), l]);
  return [...byHand.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([handNumber, ls]) => {
      let header = "";
      const streets: { name: string; cards: string; lines: string[] }[] = [{ name: "Preflop", cards: "", lines: [] }];
      const board: string[] = [];
      for (const l of ls) {
        const start = /^Hand \d+ \(([^)]*)\): (.*) has the button$/.exec(l.text);
        if (start) {
          header = `${start[1]} · ${start[2]} dealer`;
          continue;
        }
        const st = STREET.exec(l.text);
        if (st) {
          streets.push({ name: st[2] ? `${st[1]} (${st[2]})` : st[1]!, cards: st[3]!, lines: [] });
          if (!st[2] || /board 1|run 1/.test(st[2])) board.push(st[3]!);
          continue;
        }
        streets[streets.length - 1]!.lines.push(l.text);
      }
      return { handNumber, header, streets: streets.filter((s, i) => i === 0 || s.lines.length > 0 || s.cards), board: board.join(" ") };
    });
}

export interface FinishedHand {
  readonly handNumber: number;
  readonly at: string;
  /** "Maya won 240 with three kings", "You won 36 · uncontested", "Split pot · Raj and you". */
  readonly summary: string;
  readonly board: string;
}

/** Finished hands, newest first: from the ledger's HAND_WON rows; the board from the live log when it had it. */
export function finishedHands(ledger: LedgerView | null, hands: readonly LogHand[], you: string, current: number | null): FinishedHand[] {
  if (!ledger) return [];
  const byHand = new Map<number, { at: string; winners: { who: string; amount: number; hand: string | null }[] }>();
  for (const e of ledger.timeline) {
    if (e.kind !== "HAND_WON" || e.handNumber === current) continue;
    const h = byHand.get(e.handNumber) ?? { at: e.at, winners: [] };
    h.winners.push({ who: e.alias === you ? "you" : e.nickname, amount: e.amount, hand: e.detail });
    byHand.set(e.handNumber, h);
  }
  const boards = new Map(hands.map((h) => [h.handNumber, h.board]));
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return [...byHand.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([handNumber, h]) => {
      const w = h.winners;
      const summary =
        w.length > 1
          ? `Split pot · ${w.map((x) => x.who).sort((a, b) => Number(a === "you") - Number(b === "you")).join(" and ")}`
          : `${cap(w[0]!.who)} won ${w[0]!.amount}${w[0]!.hand ? ` with ${w[0]!.hand.charAt(0).toLowerCase()}${w[0]!.hand.slice(1)}` : " · uncontested"}`;
      return { handNumber, at: h.at, summary, board: boards.get(handNumber) ?? "" };
    });
}

/** P10b action banner (NEW): the last action in a snapshot's cues, in words ("Leo checks", "Maya raises to 12"). */
export function lastAction(view: TableView, cues: readonly Cue[]): { seat: number; name: string; text: string } | null {
  const a = [...cues].reverse().find((c): c is Extract<Cue, { kind: "ACTION" }> => c.kind === "ACTION");
  if (!a) return null;
  const name = a.seat === view.you.seat ? "You" : (view.seats.find((s) => s.seat === a.seat)?.player?.nickname ?? `Seat ${a.seat}`);
  const you = a.seat === view.you.seat;
  const verb =
    a.action === "FOLD" ? (you ? "fold" : "folds") : a.action === "CHECK" ? (you ? "check" : "checks") : a.action === "CALL" ? `${you ? "call" : "calls"} ${a.amount ?? ""}` : a.action === "BET" ? `${you ? "bet" : "bets"} ${a.amount ?? ""}` : `${you ? "raise" : "raises"} to ${a.amount ?? ""}`;
  return { seat: a.seat, name, text: `${verb.trim()}${a.allIn ? " all in" : ""}` };
}

/** Your own lines in the second person: "Ari calls 12" → "You call 12" (the viewer's nickname only). */
export function asYou(line: string, nickname: string): string {
  if (!nickname) return line;
  const esc = nickname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return line.replace(new RegExp(`^${esc} (posts|calls|checks|folds|bets|raises|shows|wins|mucks|discarded|collects)\\b`), (_m, v: string) => `You ${v === "discarded" ? v : v.replace(/s$/, "")}`).replace(new RegExp(` ${esc}$`), " you");
}

/** "Nina posts the small blind 2" → "Nina posts 2" (P10: blinds read short and quiet). */
export function shortPost(line: string): string {
  return line.replace(/ posts (?:the )?(?:small blind|big blind|ante|a blind|straddle) /, " posts ");
}

/** A street's lines as the design shows them: posts together on one quiet row, other actions two to a row. */
export function logRows(lines: readonly string[], nickname: string): { text: string; quiet: boolean }[] {
  const posts = lines.filter((l) => / posts /.test(l)).map((l) => asYou(shortPost(l), nickname));
  const rest = lines.filter((l) => !/ posts /.test(l)).map((l) => asYou(l, nickname));
  const out: { text: string; quiet: boolean }[] = [];
  if (posts.length) out.push({ text: posts.join(" · "), quiet: true });
  for (let i = 0; i < rest.length; i += 2) {
    const pair = rest.slice(i, i + 2);
    // Only short actions share a row; a long line (a win, a show) stands alone.
    if (pair.length === 2 && pair.every((x) => x.length <= 18)) out.push({ text: `${pair[0]} · ${pair[1]!.charAt(0).toLowerCase()}${pair[1]!.slice(1)}`, quiet: false });
    else {
      out.push({ text: pair[0]!, quiet: false });
      if (pair[1]) out.push({ text: pair[1], quiet: false });
    }
  }
  return out;
}
