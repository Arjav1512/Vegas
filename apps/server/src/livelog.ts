/**
 * Live log (amended INV-9, RQ-52): human-readable lines for the public events of a hand. Pure.
 *
 * Only PUBLIC events are read; anything else (hole cards, discards, deck) is ignored, so a line can never carry
 * hidden information. The lines are sentences for reading, not a structured hand record.
 */
import type { DomainEvent } from "@vegas/engine";

const SUIT: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };
const RANK: Record<string, string> = { T: "10" };

export function cardText(c: string): string {
  return `${RANK[c[0]!] ?? c[0]}${SUIT[c[1]!] ?? ""}`;
}

const cards = (v: unknown): string => (Array.isArray(v) ? (v as string[]).map(cardText).join(" ") : "");
const n = (v: unknown): string => (typeof v === "number" ? v.toLocaleString("en-US") : "?");

const POST: Record<string, string> = { SB: "the small blind", BB: "the big blind", EXTRA_BB: "a big blind to come in", ANTE: "an ante", BOMB: "into the bomb pot" };
const STREET: Record<string, string> = { FLOP: "Flop", TURN: "Turn", RIVER: "River" };

export interface LogContext {
  readonly handNumber: number;
  /** Nickname for a seat in this hand. */
  readonly name: (seat: number) => string;
  /** Boards in this hand (labels "board 1/2" only when there are two). */
  readonly boards: number;
}

/** Lines for one event; [] for events the log does not show. */
export function logLines(ev: DomainEvent, ctx: LogContext): string[] {
  if (ev.visibility !== "PUBLIC") return [];
  const p = ev.payload;
  const who = (k = "seat") => ctx.name(p[k] as number);
  switch (ev.type) {
    case "HAND_STARTED": {
      const variant = typeof p.variant === "string" ? p.variant : "";
      return [`Hand ${ctx.handNumber} (${variant}): ${who("button")} has the button`];
    }
    case "FORCED_BET_POSTED":
      return [`${who()} posts ${POST[p.kind as string] ?? "a blind"} ${n(p.amount)}${p.allIn ? " (all-in)" : ""}`];
    case "ACTION_TAKEN": {
      const a = p.action as string;
      const tail = `${p.allIn && a !== "FOLD" && a !== "CHECK" ? " (all-in)" : ""}${p.timeout ? " (time ran out)" : ""}`;
      const verb = a === "FOLD" ? "folds" : a === "CHECK" ? "checks" : a === "CALL" ? `calls ${n(p.amount)}` : a === "BET" ? `bets ${n(p.amount)}` : `raises to ${n(p.amount)}`;
      return [`${who()} ${verb}${tail}`];
    }
    case "STREET_DEALT": {
      const label = [ctx.boards > 1 ? `board ${p.board as number}` : "", (p.run as number) > 1 ? `run ${p.run as number}` : ""].filter(Boolean).join(", ");
      return [`${STREET[p.street as string] ?? "Board"}${label ? ` (${label})` : ""}: ${cards(p.cards)}`];
    }
    case "UNCALLED_RETURNED":
      return [`${n(p.amount)} uncalled returned to ${who()}`];
    case "SHOWDOWN_REVEAL": {
      const names = Array.isArray(p.handNames) ? (p.handNames as string[]) : [];
      return [`${who()} shows ${cards(p.cards)}${names.length ? ` (${names.join(" / ")})` : ""}`];
    }
    case "HANDS_REVEALED":
      return ((p.reveals as { seat: number; cards: string[] }[]) ?? []).map((r) => `${ctx.name(r.seat)} shows ${cards(r.cards)} (all in)`);
    case "SHOWDOWN_MUCK":
      return [`${who()} mucks`];
    case "CARDS_SHOWN":
      return [`${who()} shows ${cards(p.cards)}`];
    case "POT_AWARDED": {
      const pot = (p.pot as number) === 0 ? "the main pot" : `side pot ${p.pot as number}`;
      const where = [ctx.boards > 1 ? `board ${p.board as number}` : "", (p.run as number) > 1 || p.runs === 2 ? `run ${p.run as number}` : ""].filter(Boolean).join(", ");
      const shares = (p.shares as { seat: number; amount: number }[]) ?? [];
      const hand = typeof p.handName === "string" ? ` with ${(p.handName as string).toLowerCase()}` : "";
      return shares.map((s) => `${ctx.name(s.seat)} wins ${n(s.amount)} from ${pot}${where ? ` (${where})` : ""}${hand}`);
    }
    case "RIT_VOTED":
      return [`${who()} ${p.vote ? "wants" : "does not want"} to run it twice`];
    case "RIT_DECIDED":
      return [p.runs === 2 ? "Running it twice" : "Running it once"];
    case "DISCARD_DONE":
      return [`${who()} discarded`];
    case "RABBIT_DEALT":
      return [`Rabbit hunt (asked by ${who("requestedBy")}): ${cards(p.cards)}`];
    case "BOUNTY_PAID":
      return [`${who("winner")} collects the 7-2 bounty: ${n(p.total)}`];
    case "JACKPOT_DROP":
      return [`${n(p.amount)} goes to the bad beat jackpot`];
    default:
      return [];
  }
}
