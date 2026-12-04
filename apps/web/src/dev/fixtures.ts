// Fixed TableView states that reproduce the design reference screens (docs/design-system/reference/*.png), for the
// dev screen harness (/dev/screen/<Screen>) and the Playwright visual snapshots. Synthetic data only.
import type { TableView } from "@vegas/protocol";

/** Fixed server time for every fixture, so countdowns render the same each time. */
export const NOW = 1_800_000_000_000;

type Hand = NonNullable<TableView["hand"]>;
type HandSeat = Hand["seats"][number];
type Slot = TableView["seats"][number];
type Player = NonNullable<Slot["player"]>;

const CONFIG: TableView["config"] = {
  variant: "NLHE",
  smallBlind: 1,
  bigBlind: 2,
  maxSeats: 9,
  minBuyIn: 100,
  actionTimeoutSec: 30,
  betweenHandsSec: 5,
  timeBankSec: 30,
  timeBankRefillHands: 10,
  autoApprove: false,
  showHandStrength: true,
  chatEnabled: true,
  guestChat: true,
  liveLog: false,
  allowRebuys: true,
  ante: 0,
  dealToAway: false,
  runItTwice: true,
  rabbitHunt: true,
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
  blindLevels: true,
  blindLevelMinutes: 20,
};

/** The reference table: you in seat 1, then clockwise Nina, Theo, Sam, Priya, Maya, Raj, Leo, Ollie. */
export const NAMES: Record<number, { name: string; stack: number }> = {
  1: { name: "Ari", stack: 436 },
  2: { name: "Nina", stack: 188 },
  3: { name: "Theo", stack: 530 },
  4: { name: "Sam", stack: 240 },
  5: { name: "Priya", stack: 96 },
  6: { name: "Maya", stack: 356 },
  7: { name: "Raj", stack: 702 },
  8: { name: "Leo", stack: 265 },
  9: { name: "Ollie", stack: 150 },
};

function player(seat: number, over: Partial<Player> = {}): Player {
  const n = NAMES[seat]!;
  return { alias: `sp_${seat}`, nickname: n.name, stack: n.stack, status: "ACTIVE", connected: true, isHost: seat === 1, isCohost: false, inHand: true, ...over };
}

function handSeat(seat: number, over: Partial<HandSeat> = {}): HandSeat {
  return { seat, stack: NAMES[seat]!.stack, streetContribution: 0, folded: false, allIn: false, lastAction: null, cardCount: 2, cards: null, shown: false, mucked: false, shownCards: [], hasDiscarded: false, discarded: null, ...over };
}

export function baseView(over: Partial<TableView> = {}): TableView {
  return {
    protocolVersion: 1,
    tableId: "tbl_fixture",
    name: "Friday Night",
    config: CONFIG,
    availableVariants: ["NLHE", "PLO4", "PIN", "DBO"],
    pendingSettings: null,
    blinds: { level: 1, smallBlind: 1, bigBlind: 2, ante: 0, nextLevelAt: NOW + (8 * 60 + 12) * 1000 },
    rit: null,
    discard: null,
    bombPotNext: false,
    jackpot: null,
    highHand: null,
    status: "RUNNING",
    started: true,
    handNumber: 48,
    nextHandAt: null,
    you: {
      alias: "sp_1",
      nickname: "Ari",
      isHost: true,
      seat: 1,
      pendingChips: 0,
      request: null,
      handLabel: "Pair of kings",
      timeBankSec: 30,
      isCohost: false,
      canManage: true,
      muted: false,
      canChat: true,
      discardPending: false,
      ritPending: false,
      canShow: false,
      canRabbit: false,
    },
    players: [],
    requests: [],
    paused: false,
    pausePending: false,
    ended: false,
    canShuffle: false,
    seats: Array.from({ length: 9 }, (_, i) => ({ seat: i + 1, player: player(i + 1) })),
    hand: null,
    turn: null,
    legal: null,
    canStart: false,
    cues: [],
    ...over,
  };
}

/** S6: Maya is deciding on the flop (18 s left); you hold A♥ K♣ and have picked Check / Fold. */
function s6(facingBet: boolean): TableView {
  const folded = [2, 3, 5, 7, 9];
  const seats: HandSeat[] = [1, 2, 3, 5, 6, 7, 8, 9].map((s) =>
    handSeat(s, {
      folded: folded.includes(s),
      cards: s === 1 ? ["Ah", "Kc"] : null,
      ...(facingBet && s === 6 ? { streetContribution: 20, lastAction: "BET" as const } : {}),
    }),
  );
  const hand: Hand = {
    variant: "NLHE",
    street: "FLOP",
    status: "BETTING",
    button: 9,
    sbSeat: 1,
    bbSeat: 2,
    boards: [["Kh", "9s", "4d"]],
    currentBet: facingBet ? 20 : 0,
    potTotal: facingBet ? 80 : 60,
    pots: [{ amount: 60, eligible: [1, 6, 8] }],
    toAct: facingBet ? 8 : 6,
    seats,
    result: null,
    secondRun: null,
    rabbit: null,
    bombPot: false,
    bounty: null,
  };
  const base = baseView();
  return {
    ...base,
    seats: base.seats.map((s) => (s.seat === 4 ? { ...s, player: player(4, { status: "SITTING_OUT", inHand: false }) } : s)),
    hand,
    turn: { seat: facingBet ? 8 : 6, deadline: NOW + 18_000, timeBank: false },
  };
}

export interface ScreenFixture {
  readonly view: TableView;
  /** The pre-action already chosen in the reference. */
  readonly preAction?: "checkFold" | "check" | "callAny" | "fold" | "call";
}

export const SCREENS: Record<string, ScreenFixture> = {
  S6PreActions: { view: s6(false), preAction: "checkFold" },
  S6bPreActionsBet: { view: s6(true), preAction: "call" },
};
