// Shared TableView pieces for web unit tests: one place to update when the protocol grows.
import type { TableView } from "@vegas/protocol";

export const CONFIG: TableView["config"] = {
  variant: "NLHE",
  smallBlind: 1,
  bigBlind: 2,
  maxSeats: 2,
  minBuyIn: 40,
  actionTimeoutSec: 30,
  betweenHandsSec: 5,
  timeBankSec: 30,
  timeBankRefillHands: 10,
  autoApprove: false,
  showHandStrength: true,
  chatEnabled: true,
  guestChat: true,
  spectatorChat: false,
  liveLog: false,
  allowRebuys: true,
  approveAddedChips: false,
  ante: 0,
  dealToAway: false,
  runItTwice: false,
  rabbitHunt: false,
  showCards: true,
  revealAllIn: false,
  bounty72: 0,
  bombPotEvery: 0,
  bombPotBB: 5,
  bombPotDoubleBoard: false,
  jackpot: false,
  jackpotDropBB: 1,
  jackpotCapBB: 100,
  badBeatQualifier: "QUAD_EIGHTS",
  jackpotMinDealtIn: 4,
  highHand: false,
  blindLevels: false,
  blindLevelMinutes: 20,
};

export const YOU: TableView["you"] = {
  alias: "sp_a",
  nickname: "Ana",
  isHost: true,
  seat: 1,
  pendingChips: 0,
  chipRequest: null,
  request: null,
  handLabel: null,
  timeBankSec: 30,
  isCohost: false,
  canManage: true,
  muted: false,
  canChat: true,
  discardPending: false,
  ritPending: false,
  canShow: false,
  canRabbit: false,
};

/** TableView fields beyond the basics (step 3 onwards). */
export const VIEW_EXTRA = {
  availableVariants: ["NLHE"],
  pendingSettings: null,
  blinds: { level: 1, smallBlind: 1, bigBlind: 2, ante: 0, nextLevelAt: null },
  rit: null,
  discard: null,
  bombPotNext: false,
  jackpot: null,
  highHand: null,
} satisfies Partial<TableView>;

/** Hand fields beyond the basics. */
export const HAND_EXTRA = { secondRun: null, rabbit: null, bombPot: false, bounty: null } as const;
