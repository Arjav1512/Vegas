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

/** A watcher's view (no seat, not host): you see public information only. */
function watcher(base: TableView): TableView["you"] {
  return { ...base.you, alias: "sp_w", nickname: "", isHost: false, seat: null, handLabel: null, canManage: false, canChat: false };
}

/** S1: watching before sitting. Seats 1, 4 and 7 are open; Maya has bet 24 on the flop; no hole cards anywhere. */
function s1(): TableView {
  const base = baseView();
  const open = [1, 4, 7];
  const inHand = [2, 3, 5, 6, 8, 9];
  const folded = [3, 5, 9];
  const hand: Hand = {
    variant: "NLHE",
    street: "FLOP",
    status: "BETTING",
    button: 9,
    sbSeat: 2,
    bbSeat: 3,
    boards: [["Kh", "9s", "4d"]],
    currentBet: 24,
    potTotal: 108,
    pots: [{ amount: 84, eligible: [2, 6, 8] }],
    toAct: 8,
    seats: inHand.map((x) => handSeat(x, { folded: folded.includes(x), ...(x === 6 ? { streetContribution: 24, lastAction: "BET" as const } : {}) })),
    result: null,
    secondRun: null,
    rabbit: null,
    bombPot: false,
    bounty: null,
  };
  // Maya is the host in the watcher screens (S1, S2: "Maya, the host, approves seats").
  const seats = base.seats.map((x) => (open.includes(x.seat) ? { ...x, player: null } : x.seat === 6 ? { ...x, player: { ...x.player!, isHost: true } } : x));
  return { ...base, you: watcher(base), seats, hand, turn: null };
}

/** S4 / S5: the waiting room before the first hand. Seats 4, 5, 7 and 9 are open; you hold 200 in seat 1. */
function waiting(host: boolean): TableView {
  const base = baseView();
  const open = [4, 5, 7, 9];
  const seats = base.seats.map((x) =>
    open.includes(x.seat) ? { ...x, player: null } : { ...x, player: { ...x.player!, stack: x.seat === 1 ? 200 : x.player!.stack, isHost: host ? x.seat === 1 : x.seat === 6, inHand: false } },
  );
  return {
    ...base,
    status: "WAITING",
    started: false,
    handNumber: 0,
    canStart: host,
    canShuffle: host,
    blinds: { ...base.blinds, nextLevelAt: null },
    you: { ...base.you, isHost: host, canManage: host, handLabel: null },
    seats,
  };
}

export interface ScreenFixture {
  readonly view: TableView;
  /** The pre-action already chosen in the reference. */
  readonly preAction?: "checkFold" | "check" | "callAny" | "fold" | "call";
  /** A seat request open for this seat (S2). */
  readonly seatRequest?: number;
  /** Phone: the host's request card is collapsed to the header badge (S3b). */
  readonly approvalCollapsed?: boolean;
  /** S7: seconds since the pause began. */
  readonly pausedFor?: number;
  /** S8: the connection dropped. */
  readonly reconnecting?: boolean;
}

/** S3: Kabir asks for seat 4 (Sam's seat is open) while Maya decides; one more request waits. */
function s3(requests: number): TableView {
  const v = s6(false);
  const reqs = [
    { alias: "sp_k", nickname: "Kabir", seat: 4, stack: 200, away: false },
    { alias: "sp_z", nickname: "Zoe", seat: 4, stack: 300, away: false },
  ].slice(0, requests);
  return { ...v, seats: v.seats.map((x) => (x.seat === 4 ? { ...x, player: null } : x)), requests: reqs };
}

export const SCREENS: Record<string, ScreenFixture> = {
  S1Viewing: { view: s1() },
  S2SeatRequest: { view: { ...s1(), you: { ...s1().you, nickname: "Kabir" } }, seatRequest: 4 },
  S3HostApproval: { view: s3(2), preAction: "checkFold" },
  S3bHostApprovalCollapsed: { view: s3(1), preAction: "checkFold", approvalCollapsed: true },
  S4WaitingHost: { view: waiting(true) },
  S5WaitingGuest: { view: waiting(false) },
  S6PreActions: { view: s6(false), preAction: "checkFold" },
  S7Paused: { view: { ...s6(false), paused: true, status: "WAITING" }, preAction: "checkFold", pausedFor: 134 },
  S8Reconnecting: { view: s6(false), preAction: "checkFold", reconnecting: true },
  S6bPreActionsBet: { view: s6(true), preAction: "call" },
};
