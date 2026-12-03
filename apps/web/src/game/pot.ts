import type { TableView } from "@vegas/protocol";

/**
 * The pot's total: chips collected from finished streets plus this street's bets. Once the hand is settled the
 * result's pots already hold every chip (including bets still shown in front of seats), so they are not added again.
 */
export function potTotal(hand: TableView["hand"]): number {
  if (!hand) return 0;
  const collected = hand.pots.reduce((a, p) => a + p.amount, 0);
  return hand.result ? collected : collected + hand.seats.reduce((a, s) => a + s.streetContribution, 0);
}
