/**
 * Maps engine domain events to client animation cues (protocol Cue). Only PUBLIC events are mapped,
 * and only their public facts (seats, amounts, counts): never cards. SEAT_PRIVATE events such as
 * HOLE_CARDS_DEALT are dropped. A COLLECT cue marks the moment bets are swept into the pot.
 */
import type { DomainEvent } from "@vegas/engine";
import type { Cue } from "@vegas/protocol";

type P = Record<string, unknown>;

export function cuesFrom(events: readonly DomainEvent[]): Cue[] {
  const out: Cue[] = [];
  let collected = false;
  const collect = () => {
    if (!collected) out.push({ kind: "COLLECT" });
    collected = true;
  };
  for (const e of events) {
    if (e.visibility !== "PUBLIC") continue;
    const p = e.payload as P;
    switch (e.type) {
      case "HAND_STARTED":
        out.push({ kind: "HAND_STARTED", button: p.button as number, seats: (p.seats as { seat: number }[]).map((s) => s.seat) });
        break;
      case "FORCED_BET_POSTED":
        out.push({ kind: "BLIND", seat: p.seat as number, amount: p.amount as number, dead: p.kind === "ANTE" || p.kind === "BOMB" });
        break;
      case "ACTION_TAKEN":
        out.push({
          kind: "ACTION",
          seat: p.seat as number,
          action: p.action as "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE",
          amount: typeof p.amount === "number" ? p.amount : null,
          allIn: p.allIn === true,
          timeout: p.timeout === true,
        });
        break;
      case "UNCALLED_RETURNED":
        out.push({ kind: "UNCALLED", seat: p.seat as number, amount: p.amount as number });
        break;
      case "STREET_DEALT":
        collect();
        out.push({ kind: "STREET", street: p.street as "FLOP" | "TURN" | "RIVER", run: p.run as number, board: p.board as number, count: (p.cards as unknown[]).length });
        break;
      case "SHOWDOWN_REVEAL":
        collect();
        out.push({ kind: "REVEAL", seat: p.seat as number });
        break;
      case "RUNOUT_STARTED":
      case "RIT_OFFERED":
      case "DISCARD_STARTED":
        // Betting is over and no card comes yet: the bets go into the pot now.
        collect();
        break;
      case "HANDS_REVEALED":
        collect();
        for (const r of (p.reveals as { seat: number }[]) ?? []) out.push({ kind: "REVEAL", seat: r.seat });
        break;
      case "CARDS_SHOWN":
        out.push({ kind: "REVEAL", seat: p.seat as number });
        break;
      case "SHOWDOWN_MUCK":
        collect();
        out.push({ kind: "MUCK", seat: p.seat as number });
        break;
      case "POT_AWARDED":
        collect();
        out.push({ kind: "AWARD", pot: p.pot as number, run: p.run as number, board: p.board as number, shares: (p.shares as { seat: number; amount: number }[]).map((s) => ({ seat: s.seat, amount: s.amount })) });
        break;
      default:
        break;
    }
  }
  return out;
}

/** Extra pause after a hand so the client can finish showing a runout and the awards before the next deal. */
export function postHandExtraMs(cues: readonly Cue[]): number {
  const streets = cues.filter((c) => c.kind === "STREET").length;
  const reveals = cues.filter((c) => c.kind === "REVEAL").length;
  return Math.min(8000, streets * 900 + (reveals > 0 ? 1200 : 0));
}
