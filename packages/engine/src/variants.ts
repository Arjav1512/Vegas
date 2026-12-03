/** Variant framework (game-rules.md §2). A variant is data; engine code reads it, never branches on variant names. */
export type VariantId = "NLHE" | "PLO4" | "PIN" | "DBO";
export type Street = "PREFLOP" | "FLOP" | "TURN" | "RIVER";
export type BettingStructure = "NO_LIMIT" | "POT_LIMIT";
export type HandUse = "ANY_FIVE" | "EXACTLY_TWO_PLUS_THREE";

export interface BoardStreet {
  readonly street: Exclude<Street, "PREFLOP">;
  readonly cards: number;
  readonly burn: number;
}

export interface VariantSpec {
  readonly id: VariantId;
  readonly holeCards: number;
  readonly discard: { readonly count: number; readonly after: Street } | null;
  readonly boards: number;
  readonly boardStreets: readonly BoardStreet[];
  readonly betting: BettingStructure;
  readonly handUse: HandUse;
  readonly evaluator: "HIGH_STANDARD";
  readonly bountyEligible: boolean;
}

const HOLDEM_STREETS: readonly BoardStreet[] = [
  { street: "FLOP", cards: 3, burn: 1 },
  { street: "TURN", cards: 1, burn: 1 },
  { street: "RIVER", cards: 1, burn: 1 },
];

export const VARIANTS: Readonly<Record<VariantId, VariantSpec>> = {
  NLHE: { id: "NLHE", holeCards: 2, discard: null, boards: 1, boardStreets: HOLDEM_STREETS, betting: "NO_LIMIT", handUse: "ANY_FIVE", evaluator: "HIGH_STANDARD", bountyEligible: true },
  PLO4: { id: "PLO4", holeCards: 4, discard: null, boards: 1, boardStreets: HOLDEM_STREETS, betting: "POT_LIMIT", handUse: "EXACTLY_TWO_PLUS_THREE", evaluator: "HIGH_STANDARD", bountyEligible: false },
  PIN: { id: "PIN", holeCards: 3, discard: { count: 1, after: "PREFLOP" }, boards: 1, boardStreets: HOLDEM_STREETS, betting: "NO_LIMIT", handUse: "ANY_FIVE", evaluator: "HIGH_STANDARD", bountyEligible: true },
  DBO: { id: "DBO", holeCards: 4, discard: null, boards: 2, boardStreets: HOLDEM_STREETS, betting: "POT_LIMIT", handUse: "EXACTLY_TWO_PLUS_THREE", evaluator: "HIGH_STANDARD", bountyEligible: false },
};

/** Variants playable in this engine version (Phase 5 pulled forward, 2026-12-04). */
export const ENABLED_VARIANTS: readonly VariantId[] = ["NLHE", "PLO4", "PIN", "DBO"];

export const STREET_ORDER: readonly Street[] = ["PREFLOP", "FLOP", "TURN", "RIVER"];
