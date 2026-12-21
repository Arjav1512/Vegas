// Fixed TableView states that reproduce the design reference screens (docs/design-system/reference/*.png), for the
// dev screen harness (/dev/screen/<Screen>) and the Playwright visual snapshots. Synthetic data only.
import { bestFive, bestHandValue, describeHand, madeHandName, type Card } from "@vegas/engine";
import type { GameDraft, Preset } from "../game/settings";
import { withinResultsWindow, type AccountLedger, type ChatMessage, type LedgerView, type LogLine, type SettlementPayment, type TableView } from "@vegas/protocol";

/** The host's roster for the management screens: everyone seated in the 9-seat fixtures (P3, P5). */
function roster(cohosts: readonly number[] = []): TableView["players"] {
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seat) => ({
    alias: `sp_${seat}`,
    nickname: seat === 1 ? "Ari" : NAMES_FOR_ROSTER[seat]!,
    seat,
    stack: STACKS_FOR_ROSTER[seat]!,
    status: seat === 4 ? ("AWAY" as const) : ("PLAYING" as const),
    connected: true,
    isHost: seat === 1,
    isCohost: cohosts.includes(seat),
    muted: false,
  }));
}
const NAMES_FOR_ROSTER: Record<number, string> = { 2: "Nina", 3: "Theo", 4: "Sam", 5: "Priya", 6: "Maya", 7: "Raj", 8: "Leo", 9: "Ollie" };
const STACKS_FOR_ROSTER: Record<number, number> = { 1: 436, 2: 188, 3: 530, 4: 240, 5: 96, 6: 356, 7: 702, 8: 265, 9: 150 };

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
  spectatorChat: false,
  liveLog: false,
  allowRebuys: true,
  approveAddedChips: false,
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
      chipRequest: null,
      request: null,
      handLabel: "Pair of kings",
      // Your best five on the K 9 4 flop (amended INV-8): with two hole cards on a flop, all five play.
      handBest: [["Ah", "Kc", "Kh", "9s", "4d"]],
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
    pausedAt: null,
    jackpotHit: null,
    chipRequests: [],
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

/** E1 landing preview: the S6 table (synthetic players), shown scaled and inert on the landing page. */
export function previewTable(): TableView {
  return s6(false);
}

/** E6: a watcher opens the link with all nine seats taken; Maya has bet 24 on the flop. */
function e6(): TableView {
  const base = baseView();
  const folded = [5, 3, 9];
  const hand: Hand = {
    variant: "NLHE",
    street: "FLOP",
    status: "BETTING",
    button: 9,
    sbSeat: 1,
    bbSeat: 2,
    boards: [["Kh", "9s", "4d"]],
    currentBet: 24,
    potTotal: 108,
    pots: [{ amount: 84, eligible: [1, 2, 4, 6, 7, 8] }],
    toAct: 7,
    seats: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => handSeat(s, { folded: folded.includes(s), ...(s === 6 ? { streetContribution: 24, lastAction: "BET" as const } : {}) })),
    result: null,
    secondRun: null,
    rabbit: null,
    bombPot: false,
    bounty: null,
  };
  return { ...base, you: watcher(base), hand, turn: null };
}

/** E4: the engine sat you out (two timeouts in a row); the hand goes on without you. */
function e4(): TableView {
  const base = s6(false);
  const hand = base.hand!;
  return {
    ...base,
    you: { ...base.you, handLabel: null, sitOutReason: "timeouts" },
    seats: base.seats.map((s) => (s.seat === 1 ? { ...s, player: player(1, { status: "SITTING_OUT", inHand: false }) } : s)),
    hand: { ...hand, sbSeat: 2, bbSeat: 3, seats: hand.seats.filter((x) => x.seat !== 1).map((x) => (x.seat === 3 ? { ...x, folded: false } : x)) },
  };
}

/** S6: Maya is deciding on the flop (18 s left); you hold A♥ K♣ and have picked Check/Fold. */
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

type Result = NonNullable<Hand["result"]>;

interface Showdown {
  readonly board: readonly string[];
  /** Seats that showed at showdown, with their cards, made hand and best five. */
  readonly shown: ReadonlyArray<{ seat: number; cards: string[]; hand: string; best: string[] }>;
  readonly winners: ReadonlyArray<{ seat: number; amount: number }>;
  readonly handName: string;
  /** Stacks after the hand, by seat. */
  readonly stacks?: Readonly<Record<number, number>>;
  readonly heroLabel: string;
}

/** A hand just won at showdown (H1, H2): everyone else folded earlier; the next hand starts in 4 s. */
function showdown(sd: Showdown): TableView {
  const base = baseView();
  const pot = sd.winners.reduce((a, w) => a + w.amount, 0);
  const shownSeats = sd.shown.map((x) => x.seat);
  const inHand = [1, 2, 3, 5, 6, 7, 8, 9];
  const result: Result = {
    endedBy: "SHOWDOWN",
    pots: [{ index: 0, amount: pot, portions: [{ run: 1, board: 1, amount: pot, winners: sd.winners.map((w) => w.seat), shares: sd.winners.map((w) => ({ seat: w.seat, amount: w.amount })), handName: sd.handName }] }],
    reveals: sd.shown.map((x) => ({ seat: x.seat, cards: x.cards, handNames: [x.hand], bestCards: [x.best] })),
    mucks: [],
    runs: 1,
    jackpotDrop: 0,
  };
  const hand: Hand = {
    variant: "NLHE",
    street: "RIVER",
    status: "POST_HAND",
    button: 9,
    sbSeat: 1,
    bbSeat: 2,
    boards: [[...sd.board]],
    currentBet: 0,
    potTotal: pot,
    pots: [{ amount: pot, eligible: shownSeats }],
    toAct: null,
    seats: inHand.map((x) => {
      const sh = sd.shown.find((y) => y.seat === x);
      return handSeat(x, { folded: !sh, cards: sh ? sh.cards : null, shown: Boolean(sh) && x !== 1, stack: sd.stacks?.[x] ?? NAMES[x]!.stack });
    }),
    result,
    secondRun: null,
    rabbit: null,
    bombPot: false,
    bounty: null,
  };
  const seats = base.seats.map((x) => (x.seat === 4 ? { ...x, player: player(4, { status: "SITTING_OUT", inHand: false }) } : sd.stacks?.[x.seat] !== undefined ? { ...x, player: player(x.seat, { stack: sd.stacks[x.seat]! }) } : x));
  return { ...base, seats, hand, turn: null, nextHandAt: NOW + 4_000, you: { ...base.you, handLabel: sd.heroLabel } };
}

/** H3: you and Maya are all in on the turn; Maya has voted to run it twice, 7 s left. */
function ritVote(): TableView {
  const base = baseView();
  const inHand = [1, 2, 3, 5, 6, 7, 8, 9];
  const hand: Hand = {
    variant: "NLHE",
    street: "TURN",
    status: "RIT_DECISION",
    button: 9,
    sbSeat: 1,
    bbSeat: 2,
    boards: [["Kh", "9s", "4d", "2c"]],
    currentBet: 0,
    potTotal: 712,
    pots: [{ amount: 712, eligible: [1, 6] }],
    toAct: null,
    seats: inHand.map((x) =>
      x === 1 ? handSeat(1, { allIn: true, stack: 0, cards: ["Js", "Th"] }) : x === 6 ? handSeat(6, { allIn: true, stack: 0, cards: ["Ah", "Ks"], shown: true }) : handSeat(x, { folded: true }),
    ),
    result: null,
    secondRun: null,
    rabbit: null,
    bombPot: false,
    bounty: null,
  };
  const seats = base.seats.map((x) => (x.seat === 4 ? { ...x, player: player(4, { status: "SITTING_OUT", inHand: false }) } : x.seat === 1 || x.seat === 6 ? { ...x, player: player(x.seat, { stack: 0 }) } : x));
  return { ...base, seats, hand, turn: null, legal: null, rit: { votes: [{ seat: 6, vote: true }, { seat: 1, vote: null }], deadline: NOW + 7_000 }, you: { ...base.you, handLabel: "High card, king", handBest: [["Kh", "Js", "Th", "9s", "4d"]], ritPending: true } };
}

/** H4: run twice; Maya takes run 1 with a pair of kings, you take run 2 with a king-high straight. */
function ritResult(): TableView {
  const v = ritVote();
  const h = v.hand!;
  const result: NonNullable<Hand["result"]> = {
    endedBy: "SHOWDOWN",
    runs: 2,
    jackpotDrop: 0,
    mucks: [],
    pots: [
      {
        index: 0,
        amount: 712,
        portions: [
          { run: 1, board: 1, amount: 356, winners: [6], shares: [{ seat: 6, amount: 356 }], handName: "Pair of kings" },
          { run: 2, board: 1, amount: 356, winners: [1], shares: [{ seat: 1, amount: 356 }], handName: "Straight, king high" },
        ],
      },
    ],
    reveals: [
      { seat: 6, cards: ["Ah", "Ks"], handNames: ["Pair of kings", "Pair of kings"], bestCards: [["Ks", "Kh", "Ah", "9s", "7c"], ["Ks", "Kh", "Ah", "Qd", "9s"]] },
      { seat: 1, cards: ["Js", "Th"], handNames: ["High card, king", "Straight, king high"], bestCards: [["Kh", "Js", "Th", "9s", "7c"], ["Kh", "Qd", "Js", "Th", "9s"]] },
    ],
  };
  const hand: Hand = { ...h, street: "RIVER", status: "POST_HAND", boards: [["Kh", "9s", "4d", "2c", "7c"]], secondRun: [["Kh", "9s", "4d", "2c", "Qd"]], result, seats: h.seats.map((x) => (x.seat === 1 || x.seat === 6 ? { ...x, stack: 356 } : x)) };
  const seats = v.seats.map((x) => (x.seat === 1 ? { ...x, player: player(1, { stack: 356 }) } : x));
  return { ...v, seats, hand, rit: null, nextHandAt: NOW + 5_000, you: { ...v.you, ritPending: false, handLabel: null } };
}

/** H5 / H6: everyone folded to you; you win uncontested and may show your cards (and see the rabbit). */
function uncontested(o: { board: string[]; pot: number; stack: number; rabbit?: string[]; shownBy?: { seat: number; cards: string[] } }): TableView {
  const base = baseView();
  const inHand = [1, 2, 3, 5, 6, 7, 8, 9];
  const result: NonNullable<Hand["result"]> = {
    endedBy: "FOLD",
    runs: 1,
    jackpotDrop: 0,
    mucks: [],
    reveals: [],
    pots: [{ index: 0, amount: o.pot, portions: [{ run: 1, board: 1, amount: o.pot, winners: [1], shares: [{ seat: 1, amount: o.pot }], handName: null }] }],
  };
  const hand: Hand = {
    variant: "NLHE",
    street: o.board.length === 3 ? "FLOP" : o.board.length === 4 ? "TURN" : "RIVER",
    status: "POST_HAND",
    button: 9,
    sbSeat: 1,
    bbSeat: 2,
    boards: [o.board],
    currentBet: 0,
    potTotal: o.pot,
    pots: [{ amount: o.pot, eligible: [1] }],
    toAct: null,
    seats: inHand.map((x) =>
      x === 1 ? handSeat(1, { stack: o.stack, cards: ["Ah", "Kc"] }) : x === o.shownBy?.seat ? handSeat(x, { folded: true, shownCards: o.shownBy.cards }) : handSeat(x, { folded: true }),
    ),
    result,
    secondRun: null,
    rabbit: o.rabbit ? [o.rabbit] : null,
    bombPot: false,
    bounty: null,
  };
  const seats = base.seats.map((x) => (x.seat === 4 ? { ...x, player: player(4, { status: "SITTING_OUT", inHand: false }) } : x.seat === 1 ? { ...x, player: player(1, { stack: o.stack }) } : x));
  return { ...base, config: { ...base.config, rabbitHunt: Boolean(o.rabbit) }, seats, hand, turn: null, legal: null, nextHandAt: NOW + 5_000, you: { ...base.you, handLabel: "Pair of kings", canShow: true, canRabbit: false } };
}

/** H7: a double-board bomb pot on the flop; everyone put in 10, Nina acts first. */
function bombPot(): TableView {
  const base = s6(false);
  const inHand = [1, 2, 3, 5, 6, 7, 8, 9];
  const hand: Hand = {
    ...base.hand!,
    boards: [
      ["8s", "8d", "3h"],
      ["Kc", "9h", "5d"],
    ],
    potTotal: 80,
    pots: [{ amount: 80, eligible: inHand }],
    toAct: 2,
    bombPot: true,
    seats: inHand.map((x) => handSeat(x, { cards: x === 1 ? ["Ah", "9c"] : null, stack: x === 1 ? 430 : NAMES[x]!.stack })),
  };
  const seats = base.seats.map((x) => (x.seat === 1 ? { ...x, player: player(1, { stack: 430 }) } : x));
  return { ...base, seats, hand, turn: { seat: 2, deadline: NOW + 22_000, timeBank: false }, you: { ...base.you, handLabel: "Board 1: Pair of eights · Board 2: Pair of nines", handBest: [["Ah", "9c", "8s", "8d", "3h"], ["Ah", "9c", "Kc", "9h", "5d"]] } };
}

/** H8: you win with 7-2 at showdown against Theo; the seven others dealt in pay the 5-chip bounty. */
function bounty72(): TableView {
  const v = showdown({
    board: ["Kh", "7s", "2h", "9c", "4d"],
    shown: [
      { seat: 1, cards: ["7d", "2c"], hand: "Two pair, sevens and twos", best: ["7s", "7d", "2h", "2c", "Kh"] },
      { seat: 3, cards: ["Kc", "Qd"], hand: "Pair of kings", best: ["Kh", "Kc", "Qd", "9c", "7s"] },
    ],
    winners: [{ seat: 1, amount: 120 }],
    handName: "Two pair, sevens and twos",
    stacks: { 1: 567 },
    heroLabel: "Two pair, sevens and twos",
  });
  return { ...v, nextHandAt: NOW + 5_000, hand: { ...v.hand!, bounty: { winner: 1, total: 35 } } };
}

/** H10: Theo's four nines win 180 and become the high hand of the session; you folded. */
function highHand(): TableView {
  const v = showdown({
    board: ["9c", "9d", "Ks", "2h", "9h"],
    shown: [{ seat: 3, cards: ["9s", "Ac"], hand: "Four of a kind, nines", best: ["9c", "9d", "9h", "9s", "Ks"] }],
    winners: [{ seat: 3, amount: 180 }],
    handName: "Four of a kind, nines",
    stacks: { 1: 412 },
    heroLabel: "Pair of kings",
  });
  const hand = { ...v.hand!, seats: v.hand!.seats.map((x) => (x.seat === 1 ? { ...x, folded: true, cards: ["Ah", "Kc"] } : x)) };
  return { ...v, hand, highHand: { nickname: "Theo", handName: "Four of a kind, nines", cards: ["9s", "Ac"], handNumber: v.handNumber }, you: { ...v.you, handLabel: null } };
}

/** H9: Maya's straight flush beats Theo's four fours; the 1,200 jackpot is shared 600 / 300 / 6 x 50. You folded. */
function jackpotHit(): TableView {
  const v = showdown({
    board: ["9h", "Th", "Jh", "4s", "4d"],
    shown: [
      { seat: 6, cards: ["Qh", "Kh"], hand: "Straight flush, king high", best: ["Kh", "Qh", "Jh", "Th", "9h"] },
      { seat: 3, cards: ["4c", "4h"], hand: "Four of a kind, fours", best: ["4c", "4h", "4s", "4d", "Jh"] },
    ],
    winners: [{ seat: 6, amount: 380 }],
    handName: "Straight flush, king high",
    stacks: { 1: 474 },
    heroLabel: "",
  });
  const hand = { ...v.hand!, seats: v.hand!.seats.map((x) => (x.seat === 1 ? { ...x, folded: true, cards: ["8c", "3d"] } : x)) };
  return {
    ...v,
    hand,
    nextHandAt: NOW + 8_000,
    jackpot: { balance: 1200 },
    jackpotHit: { handNumber: v.handNumber, total: 1200, loser: { seat: 3, amount: 600 }, winner: { seat: 6, amount: 300 }, table: { seats: [1, 2, 5, 7, 8, 9], each: 50, amount: 300 } },
    you: { ...v.you, handLabel: null },
  };
}

/** V1 / V1b: PLO on the flop; Maya bet 20, Leo called... you to act with A♥ K♣ Q♥ J♦ (stack 436, or 96 all in). */
function ploTurn(stack: number): TableView {
  const base = s6(false);
  const inHand = [1, 6, 8];
  const max = Math.min(120, stack);
  const hand: Hand = {
    ...base.hand!,
    variant: "PLO4",
    currentBet: 20,
    potTotal: 80,
    pots: [{ amount: 60, eligible: inHand }],
    toAct: 1,
    seats: [1, 2, 3, 5, 6, 7, 8, 9].map((x) =>
      handSeat(x, {
        folded: !inHand.includes(x),
        cardCount: 4,
        cards: x === 1 ? ["Ah", "Kc", "Qh", "Jd"] : null,
        stack: x === 1 ? stack : NAMES[x]!.stack,
        ...(x === 6 ? { streetContribution: 20, lastAction: "BET" as const } : {}),
      }),
    ),
  };
  const seats = base.seats.map((x) => (x.seat === 1 ? { ...x, player: player(1, { stack }) } : x));
  const presets = [
    { label: "Min", amount: 40 },
    { label: "½ Pot", amount: 70 },
    { label: "¾ Pot", amount: 95 },
    stack < 120 ? { label: "All-in", amount: stack } : { label: "Max", amount: 120 },
  ];
  return {
    ...base,
    config: { ...base.config, variant: "PLO4" },
    seats,
    hand,
    turn: { seat: 1, deadline: NOW + 18_000, timeBank: false },
    legal: { canCheck: false, callAmount: 20, raise: { kind: "RAISE", min: 40, max }, allInTo: stack, presets },
    you: { ...base.you, handLabel: "Pair of kings" },
  };
}

/** V1c: the same spot in No-Limit Hold'em with A♥ K♣: all five raise presets (Min, ½ Pot, ¾ Pot, Pot, All-in). */
function nlheTurn(): TableView {
  const v = ploTurn(436);
  const hand: Hand = { ...v.hand!, variant: "NLHE", seats: v.hand!.seats.map((x) => ({ ...x, cardCount: 2, cards: x.seat === 1 ? ["Ah", "Kc"] : x.cards })) };
  const presets = [
    { label: "Min", amount: 40 },
    { label: "½ Pot", amount: 70 },
    { label: "¾ Pot", amount: 95 },
    { label: "Pot", amount: 120 },
    { label: "All-in", amount: 436 },
  ] as const;
  return { ...v, config: { ...v.config, variant: "NLHE" }, hand, legal: { ...v.legal!, raise: { kind: "RAISE", min: 40, max: 436 }, allInTo: 436, presets: [...presets] } };
}

/** V2: PLO showdown: Maya's K♠ K♦ make three kings and beat your pair of aces. */
function ploShowdown(): TableView {
  const v = showdown({
    board: ["Kh", "9s", "4d", "7h", "2c"],
    shown: [
      { seat: 6, cards: ["Ks", "Kd", "Qc", "Jc"], hand: "Three of a kind, kings", best: ["Kh", "Ks", "Kd", "9s", "7h"] },
      { seat: 1, cards: ["Ah", "Ac", "9d", "8s"], hand: "Pair of aces", best: ["Ah", "Ac", "Kh", "9s", "7h"] },
    ],
    winners: [{ seat: 6, amount: 240 }],
    handName: "Three of a kind, kings",
    stacks: { 1: 412 },
    heroLabel: "Pair of aces",
  });
  const hand = { ...v.hand!, variant: "PLO4" as const, seats: v.hand!.seats.map((x) => ({ ...x, cardCount: 4 })) };
  return { ...v, config: { ...v.config, variant: "PLO4" }, hand };
}

/** V3: Pineapple, before the flop: everyone discards at once; you, Priya and Leo are still choosing (12 s left). */
function pineappleDiscard(mine: readonly string[] = ["As", "Qs", "7c"]): TableView {
  const base = s6(false);
  const inHand = [1, 2, 3, 5, 6, 8, 9];
  const hand: Hand = {
    ...base.hand!,
    variant: "PIN",
    street: "PREFLOP",
    status: "DISCARD",
    boards: [[]],
    currentBet: 0,
    potTotal: 60,
    pots: [{ amount: 60, eligible: inHand }],
    toAct: null,
    seats: [1, 2, 3, 5, 6, 7, 8, 9].map((x) => handSeat(x, { folded: !inHand.includes(x), cardCount: 3, cards: x === 1 ? [...mine] : null })),
  };
  return {
    ...base,
    config: { ...base.config, variant: "PIN", actionTimeoutSec: 20 },
    hand,
    turn: null,
    discard: { waiting: [1, 5, 8], deadline: NOW + 12_000 },
    you: { ...base.you, handLabel: null, discardPending: true },
  };
}

/** V4: Double Board Omaha: Maya's flush takes board 1, your queen-high straight takes board 2; 180 each. */
function doubleBoard(): TableView {
  const v = showdown({
    board: ["Kh", "9s", "4d", "7h", "2h"],
    shown: [
      { seat: 6, cards: ["Ah", "6h", "Tc", "Td"], hand: "Flush, ace high", best: ["Ah", "Kh", "7h", "6h", "2h"] },
      { seat: 1, cards: ["Ac", "Kd", "Ts", "9h"], hand: "Pair of kings", best: ["Kh", "Kd", "Ac", "9s", "7h"] },
    ],
    winners: [{ seat: 6, amount: 180 }],
    handName: "Flush, ace high",
    stacks: { 1: 592 },
    heroLabel: "Board 1: Pair of kings · Board 2: Straight, queen high",
  });
  const r = v.hand!.result!;
  const result = {
    ...r,
    pots: [
      {
        index: 0,
        amount: 360,
        portions: [
          { run: 1, board: 1, amount: 180, winners: [6], shares: [{ seat: 6, amount: 180 }], handName: "Flush, ace high" },
          { run: 1, board: 2, amount: 180, winners: [1], shares: [{ seat: 1, amount: 180 }], handName: "Straight, queen high" },
        ],
      },
    ],
    reveals: [
      { seat: 6, cards: ["Ah", "6h", "Tc", "Td"], handNames: ["Flush, ace high", "Pair of tens"], bestCards: [["Ah", "Kh", "7h", "6h", "2h"], ["Tc", "Td", "Qc", "Jd", "8s"]] },
      { seat: 1, cards: ["Ac", "Kd", "Ts", "9h"], handNames: ["Pair of kings", "Straight, queen high"], bestCards: [["Kh", "Kd", "Ac", "9s", "7h"], ["Qc", "Jd", "Ts", "9h", "8s"]] },
    ],
  };
  const hand = { ...v.hand!, variant: "DBO" as const, boards: [["Kh", "9s", "4d", "7h", "2h"], ["Qc", "Jd", "8s", "3c", "2d"]], potTotal: 360, result, seats: v.hand!.seats.map((x) => ({ ...x, cardCount: 4 })) };
  return { ...v, config: { ...v.config, variant: "DBO" }, hand, nextHandAt: NOW + 5_000 };
}

/** The ledger screens' clock: 22:41, so the session (from 20:27) has run 2h 14m. */
export const LEDGER_NOW = Date.parse("2026-12-04T22:41:00.000Z");

/** P7-P9: the ledger after 48 hands: nine players, balanced; one payment already marked paid. */
function ledgerFixture(): LedgerView {
  const p = [
    ["sp_1", "Ari", 1, 200, 436],
    ["sp_7", "Raj", 7, 400, 702],
    ["sp_6", "Maya", 6, 300, 356],
    ["sp_4", "Sam", 4, 200, 240],
    ["sp_3", "Theo", 3, 500, 530],
    ["sp_8", "Leo", 8, 300, 265],
    ["sp_2", "Nina", 2, 300, 188],
    ["sp_5", "Priya", 5, 300, 96],
    ["sp_9", "Ollie", 9, 400, 87],
  ] as const;
  const rows = p.map(([alias, nickname, seat, buyIn, stack]) => ({ alias, nickname, seat, buyIn, rebuys: { count: 0, amount: 0 }, adjustments: 0, cashOut: 0, stack, net: stack - buyIn }));
  const at = (hm: string) => `2026-12-04T${hm}:00.000Z`;
  const ev = (hm: string, handNumber: number, kind: LedgerView["timeline"][number]["kind"], alias: string, nickname: string, amount: number, extra: { by?: string; reason?: string; detail?: string } = {}) => ({
    at: at(hm),
    handNumber,
    kind,
    alias,
    nickname,
    amount,
    by: extra.by ?? null,
    reason: extra.reason ?? null,
    detail: extra.detail ?? null,
  });
  const timeline = [
    ev("20:27", 0, "SESSION_STARTED", "", "", 0, { detail: "NLH 1/2" }),
    ev("21:02", 12, "HIGH_HAND", "sp_3", "Theo", 0, { detail: "Four of a kind, nines" }),
    ev("21:20", 18, "BUY_IN", "sp_5", "Priya", 300, { detail: "5" }),
    ev("21:55", 30, "LEVEL_UP", "", "", 2, { detail: "2/4" }),
    ev("22:12", 39, "BOUNTY", "sp_1", "Ari", 35),
    ev("22:30", 45, "SEAT_REQUESTED", "sp_k", "Kabir", 0, { detail: "4" }),
    ev("22:31", 45, "ADJUSTMENT", "sp_4", "Sam", 40, { by: "you", reason: "Correction" }),
    ev("22:38", 47, "REBUY", "sp_8", "Leo", 200, { by: "you" }),
    ev("22:41", 48, "HAND_WON", "sp_6", "Maya", 240, { detail: "Three of a kind, kings" }),
  ];
  const t = (from: string, fromNickname: string, to: string, toNickname: string, amount: number, paid = false) => ({ from, fromNickname, to, toNickname, amount, paid });
  const preview = [
    t("sp_9", "Ollie", "sp_7", "Raj", 302, true),
    t("sp_9", "Ollie", "sp_1", "Ari", 11),
    t("sp_5", "Priya", "sp_1", "Ari", 204),
    t("sp_2", "Nina", "sp_1", "Ari", 21),
    t("sp_2", "Nina", "sp_6", "Maya", 56),
    t("sp_2", "Nina", "sp_4", "Sam", 35),
    t("sp_8", "Leo", "sp_4", "Sam", 5),
    t("sp_8", "Leo", "sp_3", "Theo", 30),
  ];
  return { rows, totals: { buyIn: 2900, rebuys: 0, adjustments: 0, cashOut: 0, stack: 2900, net: 0 }, jackpot: null, timeline, final: false, settlement: null, preview, hands: 48 };
}

const pay = (id: string, amount: number, at: string, by: string, byNickname: string, extra: Partial<SettlementPayment> = {}): SettlementPayment => ({ id, amount, at, by, byNickname, reverses: null, reversed: false, ...extra });

/**
 * E7: the session ended at 22:47 after 2h 14m; everyone cashed out (P4: the fixed list with ids). Ollie has paid Raj
 * in full, Priya has paid Ari 100 of 204 and Nina has paid Sam 20 of 35.
 */
export function sessionEndedFixture(): { view: TableView; ledger: LedgerView } {
  const l = ledgerFixture();
  const timeline = [
    { ...l.timeline[0]!, at: "2026-12-04T20:33:00.000Z" },
    ...l.timeline.slice(1),
    { at: "2026-12-04T21:40:00.000Z", handNumber: 30, kind: "HAND_WON" as const, alias: "sp_7", nickname: "Raj", amount: 712, by: null, reason: null, detail: "Straight, king high" },
  ];
  const rows = l.rows.map((r) => ({ ...r, seat: null, cashOut: r.stack, stack: 0 }));
  const paid: Record<number, SettlementPayment[]> = {
    0: [pay("pay_fx0000001", 302, "2026-12-04T22:52:00.000Z", "sp_7", "Raj")],
    2: [pay("pay_fx0000002", 100, "2026-12-04T22:55:00.000Z", "sp_5", "Priya")],
    5: [pay("pay_fx0000003", 20, "2026-12-04T23:01:00.000Z", "sp_2", "Nina")],
  };
  const settlement = l.preview!.map((t, i) => {
    const payments = paid[i] ?? [];
    const paidAmount = payments.reduce((a, p) => a + p.amount, 0);
    return { ...t, id: `stl_fixture0${i}`, paid: paidAmount >= t.amount, paidAmount, payments };
  });
  const ledger: LedgerView = { ...l, rows, timeline, final: true, settlement, preview: null, endedAt: "2026-12-04T22:47:00.000Z", totals: { ...l.totals, cashOut: l.totals.stack, stack: 0 } };
  return { view: baseView({ ended: true, started: true, status: "WAITING" }), ledger };
}

/** E7 as a guest sees it (Nina, seat 2): "Record payment" only on her own rows; other rows show only their status. */
export function sessionEndedGuestFixture(): { view: TableView; ledger: LedgerView } {
  const { view, ledger } = sessionEndedFixture();
  return { view: { ...view, you: { ...view.you, alias: "sp_2", nickname: "Nina", isHost: false, canManage: false, account: false } }, ledger };
}

/** The lifetime ledger's "today" (P4 mockups): Dec 7, 2026. Sessions within 30 days link to their results. */
export const LIFETIME_NOW = Date.parse("2026-12-07T16:00:00.000Z");

/** L1/L2: Maya's lifetime ledger: seven sessions, one partly paid, two outstanding, four completed. */
export function lifetimeFixture(): AccountLedger {
  // 16:00 UTC: the same calendar day in the time zones the screenshots are made in.
  const day = (d: string) => `${d}T16:00:00.000Z`;
  const session = (tableId: string, name: string, game: string, date: string, buyIn: number, cashOut: number) => ({ tableId, name, game, endedAt: day(date), buyIn, cashOut, net: cashOut - buyIn, open: withinResultsWindow(day(date), LIFETIME_NOW) });
  const sessions = [
    session("tbl_fxdec06", "Friday Night", "NLH 1/2", "2026-12-06", 400, 456),
    session("tbl_fxnov29", "Friday Night", "PLO 1/2", "2026-11-29", 300, 160),
    session("tbl_fxnov22", "Birthday game", "NLH 2/4", "2026-11-22", 400, 712),
    session("tbl_fxnov15", "Friday Night", "NLH 1/2", "2026-11-15", 200, 112),
    session("tbl_fxnov08", "Sunday PLO", "PLO 1/2", "2026-11-08", 200, 224),
    session("tbl_fxnov01", "Friday Night", "NLH 1/2", "2026-11-01", 400, 400),
    session("tbl_fxoct25", "Friday Night", "NLH 1/2", "2026-10-25", 200, 165),
  ];
  const you = { nickname: "Maya", you: true, guest: false };
  const p = (nickname: string, guest = false) => ({ nickname, you: false, guest });
  const s = (id: string, tableId: string, tableName: string, date: string, from: AccountLedger["settlements"][number]["from"], to: AccountLedger["settlements"][number]["to"], amount: number, payments: SettlementPayment[] = []) => ({
    id,
    tableId,
    tableName,
    endedAt: day(date),
    from,
    to,
    amount,
    paid: payments.reduce((a, x) => a + x.amount, 0),
    payments,
    you: "sp_maya",
  });
  const settlements = [
    s("stl_fxnina0001", "tbl_fxdec06", "Friday Night", "2026-12-06", p("Nina"), you, 56),
    s("stl_fxraj00001", "tbl_fxnov29", "Friday Night", "2026-11-29", you, p("Raj"), 140, [
      pay("pay_fxraj0001", 60, "2026-11-29T18:11:00.000Z", "sp_raj", "Raj"),
      pay("pay_fxraj0002", 40, "2026-12-01T13:32:00.000Z", "sp_maya", "Maya", { reversed: true }),
      pay("pay_fxraj0003", -40, "2026-12-01T13:35:00.000Z", "sp_maya", "Maya", { reverses: "pay_fxraj0002" }),
    ]),
    s("stl_fxpriya001", "tbl_fxnov22", "Birthday game", "2026-11-22", p("Priya"), you, 200, [pay("pay_fxpri0001", 200, "2026-11-23T10:00:00.000Z", "sp_priya", "Priya")]),
    s("stl_fxollie001", "tbl_fxnov22", "Birthday game", "2026-11-22", p("Ollie"), you, 112, [pay("pay_fxoll0001", 112, "2026-11-24T10:00:00.000Z", "sp_maya", "Maya")]),
    s("stl_fxsam00001", "tbl_fxnov15", "Friday Night", "2026-11-15", you, p("Sam", true), 88),
    s("stl_fxleo00001", "tbl_fxnov08", "Sunday PLO", "2026-11-08", p("Leo"), you, 24, [pay("pay_fxleo0001", 24, "2026-11-09T10:00:00.000Z", "sp_leo", "Leo")]),
    s("stl_fxtheo0001", "tbl_fxoct25", "Friday Night", "2026-10-25", you, p("Theo"), 35, [pay("pay_fxthe0001", 35, "2026-10-26T10:00:00.000Z", "sp_maya", "Maya")]),
  ];
  return { sessions, settlements, totals: { sessions: 7, net: sessions.reduce((a, x) => a + x.net, 0), owedToYou: 56, youOwe: 168 } };
}

/** Between hands, after hand 48 (the ledger screens' table): the next hand in 6 s, no hand on the felt. */
function betweenHands(): TableView {
  const base = baseView();
  return { ...base, handNumber: 48, hand: null, turn: null, legal: null, nextHandAt: NOW + 6_000, seats: base.seats.map((x) => (x.seat === 4 ? { ...x, player: player(4, { status: "SITTING_OUT", inHand: false }) } : x)) };
}

/** P10: finished hands #45-#47 in the ledger. */
function logLedger(): LedgerView {
  const l = ledgerFixture();
  const ev = (hm: string, handNumber: number, alias: string, nickname: string, amount: number, detail: string | null) => ({ at: `2026-12-04T${hm}:00.000Z`, handNumber, kind: "HAND_WON" as const, alias, nickname, amount, by: null, reason: null, detail });
  return { ...l, timeline: [ev("22:30", 45, "sp_7", "Raj", 150, "Straight, queen high"), ev("22:30", 45, "sp_1", "Ari", 150, "Straight, queen high"), ev("22:36", 46, "sp_1", "Ari", 36, null), ev("22:41", 47, "sp_6", "Maya", 240, "Three of a kind, kings")] };
}

/** P10 live log on: hand #48 so far, and hand #47 for its board. */
function logLines(): LogLine[] {
  const texts: [number, string][] = [
    [47, "Hand 47 (NLHE): Leo has the button"],
    [47, "Flop: K♥ 9♠ 4♦"],
    [47, "Turn: 7♥"],
    [47, "River: 2♣"],
    [47, "Maya wins 240 from the main pot with three kings"],
    [48, "Hand 48 (NLHE): Ollie has the button"],
    [48, "Nina posts the small blind 2"],
    [48, "Theo posts the big blind 4"],
    [48, "Leo raises to 12"],
    [48, "Ari calls 12"],
    [48, "Maya calls 12"],
    [48, "Flop: K♥ 9♠ 4♦"],
    [48, "Leo checks"],
    [48, "Ari checks"],
  ];
  return texts.map(([handNumber, text], id) => ({ id, handNumber, text }));
}

/** P11: the chat as drawn. */
function chatMessages(you: string): ChatMessage[] {
  const at = (hm: string) => Date.parse(`2026-12-04T${hm}:00.000Z`);
  return [
    { id: "c1", at: at("22:40"), alias: "sp_6", nickname: "Maya", text: "three kings don't lie", system: false },
    { id: "c2", at: at("22:40"), alias: null, nickname: "", text: "Ollie was muted by Maya", system: true },
    { id: "c3", at: at("22:41"), alias: "sp_8", nickname: "Leo", text: "one more orbit then food?", system: false },
    { id: "c4", at: at("22:41"), alias: you, nickname: "Ari", text: "pizza's on Raj", system: false },
    { id: "c5", at: at("22:42"), alias: "sp_3", nickname: "Theo", text: "seconded 🍕", system: false },
  ];
}

export interface ScreenFixture {
  readonly view: TableView;
  /** The pre-action already chosen in the reference. */
  readonly preAction?: "checkFold" | "check" | "callAny" | "fold" | "call";
  /** A seat request open for this seat (S2). */
  readonly seatRequest?: number;
  /** Phone: the host's request card is collapsed to the header badge (S3b). */
  readonly approvalCollapsed?: boolean;
  /** S8: the connection dropped. */
  readonly reconnecting?: boolean;
  /** P1: the menu is open. */
  readonly menu?: boolean;
  /** P2-P4: the settings window is open on this tab, with these edits not yet saved. */
  readonly settings?: "players" | "game" | "prefs";
  readonly edits?: Partial<GameDraft>;
  /** P5: player management open, with this row's menu open. */
  readonly roster?: { readonly menu?: string };
  /** P6: the edit-stack dialog open for this player, already filled in. */
  readonly editStack?: { readonly alias: string; readonly stack: string; readonly chip: "Correction" | "Missed payout" | "Prize" | "Other"; readonly note: string };
  /** P7-P9: the ledger open on this tab, with this ledger. */
  readonly ledger?: { readonly tab: "players" | "timeline" | "settle"; readonly data: LedgerView };
  /** P10: the hand log open, with these live-log lines and this ledger. */
  readonly handLog?: { readonly lines: readonly LogLine[]; readonly ledger: LedgerView };
  /** P10b: the action banner showing. */
  readonly banner?: { readonly name: string; readonly text: string };
  /** P11: chat open with these messages; `unread` for the collapsed rail. */
  readonly chat?: { readonly messages: readonly ChatMessage[]; readonly unread?: number };
  /** P12: the reactions tray open; bubbles showing beside seats. */
  readonly reactions?: { readonly tray: boolean; readonly seats: ReadonlyArray<[number, string]> };
  /** P13: the add-chips dialog open with this amount. */
  readonly addChips?: number;
  /** E3: toasts showing, newest first (the phone shows the first in the header slot). */
  readonly toasts?: readonly { id: number; kind: "success" | "info" | "warning" | "error"; text: string; action?: { label: string; onClick: () => void } }[];
  /** P14: the end-session dialog open, with this ledger. */
  readonly endSession?: LedgerView;
  /** P2: presets saved in this browser. */
  readonly presets?: readonly Preset[];
  /** Your turn: the raise amount already picked in the reference (V1: ½ pot 70). */
  readonly raise?: number;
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

const VS_FAIR = { fairnessVersion: 1, hand: 31, serverCommit: "d7bd2c437e3136b7d322b9626b0a3ed261332614191da37b394fa05903c5f04b", deckCommit: "422d696fa66424e9da9fc9fd8c7b0b941a8ca67131c46a8c95b457f464992472" };

/** Batch 2: you bet 60, Nina called, Maya raised to 180, Leo is deciding (bets, last actions, tens). */
function b2Action(): TableView {
  const base = baseView();
  const put: Record<number, readonly [number, string]> = { 1: [60, "BET"], 2: [60, "CALL"], 6: [180, "RAISE"] };
  const folded = [3, 5, 7, 9];
  const stacks: Record<number, number> = { 1: 376, 2: 128, 6: 176 };
  const seats = [1, 2, 3, 5, 6, 7, 8, 9].map((s) =>
    handSeat(s, { folded: folded.includes(s), cards: s === 1 ? ["Kc", "Th"] : null, stack: stacks[s] ?? NAMES[s]!.stack, ...(put[s] ? { streetContribution: put[s]![0], lastAction: put[s]![1] } : {}) }),
  );
  const hand: Hand = { variant: "NLHE", street: "FLOP", status: "BETTING", button: 9, sbSeat: 1, bbSeat: 2, boards: [["Kh", "Ts", "4d"]], currentBet: 180, potTotal: 426, pots: [{ amount: 126, eligible: [1, 2, 6, 8] }], toAct: 8, seats, result: null, secondRun: null, rabbit: null, bombPot: false, bounty: null };
  return {
    ...base,
    you: { ...base.you, handLabel: "Two pair, kings and tens", handBest: [["Kh", "Kc", "Ts", "Th", "4d"]] },
    seats: base.seats.map((s) => (s.seat === 4 ? { ...s, player: player(4, { status: "SITTING_OUT", inHand: false }) } : { ...s, player: player(s.seat, { stack: stacks[s.seat] ?? NAMES[s.seat]!.stack }) })),
    hand,
    turn: { seat: 8, deadline: NOW + 18_000, timeBank: false },
  };
}

export const SCREENS: Record<string, ScreenFixture> = {
  B2Bets: { view: b2Action(), preAction: "call" },
  // The table resting on Maya's raise, before Leo's turn (pacing).
  B2Rest: { view: { ...b2Action(), turn: null, hand: { ...b2Action().hand!, toAct: null, acted: 6 } } },
  B2Win: {
    view: showdown({
      board: ["Kh", "Ts", "4d", "Td", "2c"],
      shown: [
        { seat: 6, cards: ["As", "Ks"], hand: "Two pair, kings and tens", best: ["Kh", "Ks", "Ts", "Td", "As"] },
        { seat: 1, cards: ["Kc", "Th"], hand: "Full house, tens full of kings", best: ["Th", "Ts", "Td", "Kh", "Kc"] },
      ],
      winners: [{ seat: 1, amount: 838 }],
      handName: "Full house, tens full of kings",
      stacks: { 1: 1074, 6: 0 },
      heroLabel: "Full house, tens full of kings",
    }),
  },
  S1Viewing: { view: s1() },
  S2SeatRequest: { view: { ...s1(), you: { ...s1().you, nickname: "Kabir" } }, seatRequest: 4 },
  S3HostApproval: { view: s3(2), preAction: "checkFold" },
  S3bHostApprovalCollapsed: { view: s3(1), preAction: "checkFold", approvalCollapsed: true },
  S4WaitingHost: { view: waiting(true) },
  S5WaitingGuest: { view: waiting(false) },
  S6PreActions: { view: s6(false), preAction: "checkFold" },
  // H1: Maya's flush beats your pair of kings. (The reference gives you and Maya the same ace of hearts.)
  H1Showdown: {
    view: showdown({
      board: ["Kh", "9s", "4d", "7h", "2h"],
      shown: [
        { seat: 6, cards: ["Ah", "6h"], hand: "Flush, ace high", best: ["Ah", "Kh", "7h", "6h", "2h"] },
        { seat: 1, cards: ["Ah", "Kc"], hand: "Pair of kings", best: ["Kh", "Kc", "Ah", "9s", "7h"] },
      ],
      winners: [{ seat: 6, amount: 240 }],
      handName: "Flush, ace high",
      stacks: { 1: 412 },
      heroLabel: "Pair of kings",
    }),
  },
  H3RunItTwiceVote: { view: ritVote() },
  H4RunItTwiceResult: { view: ritResult() },
  H7BombPot: { view: bombPot(), preAction: "check" },
  H8Bounty: { view: bounty72() },
  H9Jackpot: { view: jackpotHit() },
  V1PLOTurn: { view: ploTurn(436), raise: 70 },
  V1bPLOAllIn: { view: ploTurn(96), raise: 96 },
  V1cNLHETurn: { view: nlheTurn(), raise: 70 },
  V2PLOShowdown: { view: ploShowdown() },
  V3PineappleDiscard: { view: pineappleDiscard() },
  // Text checks only: a ten is "10" on buttons too (owner, 2026-12-20).
  V3DiscardTen: { view: pineappleDiscard(["As", "Qs", "Tc"]) },
  V4DoubleBoardOmaha: { view: doubleBoard() },
  // P1: the host's menu with one seat request waiting (the request card sits under the menu).
  // P2: Game settings with three unsaved changes (action timer, 7-2 bounty, bomb pots).
  P2SettingsGame: {
    view: { ...s6(false), config: { ...s6(false).config, runItTwice: true, rabbitHunt: true, jackpot: true, badBeatQualifier: "QUAD_EIGHTS", blindLevels: true, blindLevelMinutes: 20, actionTimeoutSec: 30, timeBankSec: 30, bombPotDoubleBoard: true } },
    preAction: "checkFold",
    settings: "game",
    edits: { actionTimeoutSec: 20, bounty72: 5, bombPotEvery: 10 },
    presets: [
      { name: "Classic NLH", settings: { variant: "NLHE", smallBlind: 1, bigBlind: 2 } },
      { name: "Omaha night", settings: { variant: "PLO4", smallBlind: 1, bigBlind: 2 } },
      { name: "Action", settings: { variant: "NLHE", smallBlind: 2, bigBlind: 5, bombPotEvery: 5 } },
    ],
  },
  // Review frames (2026-12-21): the house rules each game plays, with Double Board Omaha or Pineapple picked.
  P2SettingsGameDBO: { view: { ...s6(false), config: { ...s6(false).config, runItTwice: true, rabbitHunt: true } }, preAction: "checkFold", settings: "game", edits: { variant: "DBO" } },
  P2SettingsGamePIN: { view: { ...s6(false), config: { ...s6(false).config, runItTwice: true, rabbitHunt: true } }, preAction: "checkFold", settings: "game", edits: { variant: "PIN" } },
  // P3: the Players tab: auto-approve off, add chips with approval, Maya co-host, one change (minimum buy-in).
  P3SettingsPlayers: {
    view: { ...s6(false), config: { ...s6(false).config, approveAddedChips: true, minBuyIn: 80 }, players: roster([6]) },
    preAction: "checkFold",
    settings: "players",
    edits: { minBuyIn: 100 },
  },
  P4SettingsPrefs: { view: s6(false), preAction: "checkFold", settings: "prefs" },
  // P5: the host's players list: Kabir asks for seat 4; Maya co-host, Sam away, Ollie muted; Leo's menu open.
  P5Players: {
    view: { ...s6(false), requests: [{ alias: "sp_k", nickname: "Kabir", seat: 4, stack: 200, away: false }], players: roster([6]).map((p) => (p.seat === 9 ? { ...p, muted: true } : p)) },
    preAction: "checkFold",
    roster: { menu: "sp_8" },
  },
  // QA-03 (review pack, not a design reference): Maya, deciding, and Leo dropped their connections.
  S6cDisconnected: {
    view: { ...s6(false), seats: s6(false).seats.map((x) => (x.player && (x.seat === 6 || x.seat === 8) ? { ...x, player: { ...x.player, connected: false } } : x)) },
    preAction: "checkFold",
  },
  // QA-03, QA-06 (review pack): Leo disconnected; Maya signed in, her menu open with "Make host".
  P5bPlayersHost: {
    view: { ...s6(false), players: roster([6]).map((p) => ({ ...p, connected: p.seat !== 8, account: p.seat === 1 || p.seat === 6 })) },
    preAction: "checkFold",
    roster: { menu: "sp_6" },
  },
  // P6: editing Leo's stack: 265 → 300, a correction.
  P6EditStack: {
    view: { ...s6(false), players: roster([6]) },
    preAction: "checkFold",
    editStack: { alias: "sp_8", stack: "300", chip: "Correction", note: "Pot pushed to the wrong seat on hand #46" },
  },
  P7Ledger: { view: betweenHands(), ledger: { tab: "players", data: ledgerFixture() } },
  P8LedgerTimeline: { view: betweenHands(), ledger: { tab: "timeline", data: ledgerFixture() } },
  P9SettleUp: { view: betweenHands(), ledger: { tab: "settle", data: ledgerFixture() } },
  P10HandLogOff: { view: s6(false), preAction: "checkFold", handLog: { lines: [], ledger: logLedger() } },
  P10HandLogOn: { view: { ...s6(false), handNumber: 48, config: { ...s6(false).config, liveLog: true } }, preAction: "checkFold", handLog: { lines: logLines(), ledger: logLedger() } },
  P10bActionBanner: { view: s6(false), preAction: "checkFold", banner: { name: "Leo", text: "checks" } },
  P11Chat: { view: s6(false), preAction: "checkFold", chat: { messages: chatMessages("sp_1") } },
  // P11b: Leo (under the panel) is acting, so chat is the rail with 2 unread.
  P11bChatCollapsed: { view: { ...s6(false), turn: { seat: 8, deadline: NOW + 18_000, timeBank: false }, hand: { ...s6(false).hand!, toAct: 8 } }, preAction: "checkFold", chat: { messages: chatMessages("sp_1"), unread: 2 } },
  P11dChatWatching: { view: { ...s6(false), you: watcher(s6(false)) }, chat: { messages: chatMessages("sp_w") } },
  P12Reactions: { view: s6(false), preAction: "checkFold", reactions: { tray: true, seats: [[3, "🔥"], [8, "😂"]] } },
  P13AddChips: { view: s6(false), preAction: "checkFold", addChips: 200 },
  P14EndSession: { view: s6(false), preAction: "checkFold", endSession: { ...ledgerFixture(), timeline: [...ledgerFixture().timeline, { at: "2026-12-04T21:40:00.000Z", handNumber: 30, kind: "HAND_WON", alias: "sp_1", nickname: "Ari", amount: 712, by: null, reason: null, detail: "Straight, king high" }] } },
  E4SittingOut: { view: e4() },
  E6TableFull: { view: e6() },
  E3Toasts: {
    view: s6(false),
    preAction: "checkFold",
    toasts: [
      { id: 1, kind: "success", text: "Invite link copied" },
      { id: 2, kind: "info", text: "Blinds go up to 3/6 next hand" },
      { id: 3, kind: "error", text: "Message didn't send", action: { label: "Retry", onClick: () => undefined } },
    ],
  },
  // A5 (P3): the toast after a guest keeps the session on their account.
  // P5 (review pack): the toast after creating an account at a table (owner's decision 4).
  P5TableAccountCreated: { view: s6(false), preAction: "checkFold", toasts: [{ id: 1, kind: "success", text: "Account created. Welcome to Vegas." }] },
  A5Saved: { view: s6(false), preAction: "checkFold", toasts: [{ id: 1, kind: "success", text: "Saved to your account" }] },
  P1Menu: { view: { ...s6(false), requests: [{ alias: "sp_k", nickname: "Kabir", seat: 4, stack: 200, away: false }] }, preAction: "checkFold", menu: true },
  // Verifiable shuffle on (review frames): the menu says when verification opens; the live hand log shows the commitment.
  VSMenu: { view: { ...s6(false), fairness: VS_FAIR, shuffleVerifiable: true }, preAction: "checkFold", menu: true },
  VSHandLog: { view: { ...s6(false), handNumber: 48, fairness: { ...VS_FAIR, hand: 48 }, config: { ...s6(false).config, liveLog: true } }, preAction: "checkFold", handLog: { lines: logLines(), ledger: logLedger() } },
  H10HighHand: { view: highHand() },
  H5RabbitHunt: { view: uncontested({ board: ["Kh", "9s", "4d"], pot: 36, stack: 448, rabbit: ["7c", "Qd"] }) },
  H6ShowCards: { view: uncontested({ board: ["Kh", "9s", "4d", "7c"], pot: 52, stack: 464, shownBy: { seat: 8, cards: ["Qc", "Qs"] } }) },
  // H2: you and Raj split with a queen-high straight.
  H2SplitPot: {
    view: showdown({
      board: ["8c", "9d", "Ts", "Jh", "3c"],
      shown: [
        { seat: 7, cards: ["Qs", "2d"], hand: "Straight, queen high", best: ["Qs", "Jh", "Ts", "9d", "8c"] },
        { seat: 1, cards: ["Qd", "5c"], hand: "Straight, queen high", best: ["Qd", "Jh", "Ts", "9d", "8c"] },
      ],
      winners: [
        { seat: 1, amount: 150 },
        { seat: 7, amount: 150 },
      ],
      handName: "Straight, queen high",
      stacks: { 1: 562 },
      heroLabel: "Straight, queen high",
    }),
  },
  S7Paused: { view: { ...s6(false), paused: true, pausedAt: NOW - 134_000, status: "WAITING" }, preAction: "checkFold" },
  // QA-07: the same card after a server restart cancelled the hand in progress (review pack, not a design reference).
  S7bPausedRestart: { view: { ...s6(false), hand: null, paused: true, pausedAt: NOW - 3_000, pauseReason: "RESTART_HAND_CANCELLED", status: "WAITING" } },
  S8Reconnecting: { view: s6(false), preAction: "checkFold", reconnecting: true },
  S6bPreActionsBet: { view: s6(true), preAction: "call" },
};

// ---------------------------------------------------------------- Layout matrix (e2e/card-layout.spec.ts)

export interface LayoutCase {
  readonly variant: "NLHE" | "PLO4" | "PIN" | "DBO";
  readonly seats: number;
  /**
   * runout: everyone all in with cards face up and bets still in front of them; result: the showdown, every hand
   * shown; folded: the hand ended without a showdown and players chose to show one or all of their cards; turn: your
   * turn, with your own cards and stack; bets: the flop, every seat with a bet out and one of them to act.
   */
  readonly state: "runout" | "result" | "folded" | "turn" | "bets";
  /** bets: the seat to act, and every seat's bet. */
  readonly acting?: number;
  readonly bet?: number;
  /** Two rows of cards: run it twice (result), or a double-board bomb pot. Double Board Omaha always has two. */
  readonly rows?: 1 | 2;
  readonly dealer?: number;
  readonly bounty?: boolean;
  /** The hands' true names and winners (review frames); otherwise every other seat wins, for the layout check. */
  readonly real?: boolean;
  /** The header's words: the small blind (the big blind and the next level follow) and the table's name. */
  readonly smallBlind?: number;
  readonly tableName?: string;
  readonly sittingOut?: boolean;
  /** Another deal (0 to 51). */
  readonly deal?: number;
  /** Every other player's connection dropped: their plates say "Disconnected". */
  readonly offline?: boolean;
}

/** The toasts a table can show at once (E3). */
export const LAYOUT_TOASTS: NonNullable<ScreenFixture["toasts"]> = [
  { id: 1, kind: "success", text: "Invite link copied" },
  { id: 2, kind: "info", text: "Blinds go up to 3/6 next hand" },
  { id: 3, kind: "error", text: "Message didn't send", action: { label: "Retry", onClick: () => undefined } },
];

/**
 * The layout check's overlays: ?banner=4 announces seat 4's action ("raises to 12,500", the longest words an action
 * banner shows), ?toast shows the toasts.
 */
export function layoutFixture(q: URLSearchParams): ScreenFixture {
  const view = layoutView(layoutCase(q));
  const by = Number(q.get("banner"));
  const name = view.seats.find((s) => s.seat === by)?.player?.nickname;
  return { view, ...(name ? { banner: { name, text: "raises to 12,500" } } : {}), ...(q.has("toast") ? { toasts: LAYOUT_TOASTS } : {}) };
}

/** Synthetic table for a layout check: every opponent shows cards, with long names and large stacks and bets. */
export function layoutView(c: LayoutCase): TableView {
  const base = baseView();
  // Real Pineapple players hold two cards after the discard; the layout check keeps three (shown before the flop).
  const hole = c.variant === "NLHE" || (c.variant === "PIN" && c.real && c.state !== "turn") ? 2 : c.variant === "PIN" ? 3 : 4;
  const deck = [..."AKQJT98765432"].flatMap((r) => [..."shdc"].map((s) => r + s));
  // The same mixed deal every time (a fixed step through the deck; 52 and 23 share no factor).
  const mixed = deck.map((_, i) => deck[(i * 23 + (c.deal ?? 7)) % 52]!);
  deck.splice(0, 52, ...mixed);
  const boards = [deck.splice(0, 5), deck.splice(0, 5)];
  const two = c.variant === "DBO" || c.rows === 2;
  const twice = two && c.variant !== "DBO" && c.state !== "turn";
  const seatsOf = Array.from({ length: c.seats }, (_, i) => i + 1);
  const cards = new Map(seatsOf.map((s) => [s, deck.splice(0, Math.min(hole, deck.length))]));
  // All in is all in: the stack is 0.
  const stack = (s: number) => c.state === "runout" ? 0 : [436, 10240, 98, 5125, 1500, 24800, 702, 265, 12150][s - 1]!;
  const win = (s: number) => 1200 + s;
  const result = c.state === "result" || c.state === "folded";
  const use = hole === 4 ? "EXACTLY_TWO_PLUS_THREE" : "ANY_FIVE";
  const on = (b: number) => (boards[b] ?? boards[0]!) as Card[];
  const best = (s: number, b = 0) => (c.real && c.state !== "turn" ? [...bestFive(use, cards.get(s)! as Card[], on(b))] : [...cards.get(s)!.slice(0, 2), ...boards[0]!.slice(0, 3)]);
  const value = (s: number, b: number) => (c.real && c.state !== "turn" ? bestHandValue(use, cards.get(s)! as Card[], on(b)) : 0);
  const nameOf = (s: number, b: number) => (c.real ? describeHand(value(s, b)) : b === 0 ? "Three of a kind, queens" : "Two pair, kings and nines");
  const top = (b: number) => Math.max(...seatsOf.map((s) => value(s, b)));
  const winnersOn = (k: number) => (c.state === "folded" ? [1] : c.real ? seatsOf.filter((s) => value(s, k - 1) === top(k - 1)) : seatsOf.filter((s) => s % 2 === k % 2));
  const rowsOf = two ? [1, 2] : [1];
  const showdownResult: Result = {
    endedBy: c.state === "folded" ? "FOLD" : "SHOWDOWN",
    runs: twice ? 2 : 1,
    jackpotDrop: 0,
    mucks: [],
    pots: [
      {
        index: 0,
        amount: c.real ? 480 : 9600,
        portions: rowsOf.map((k) => ({
          run: twice ? k : 1,
          board: twice ? 1 : k,
          amount: c.real ? 480 / rowsOf.length : 4800,
          // Every other seat wins a share: winners and losers side by side.
          winners: winnersOn(k),
          shares: winnersOn(k).map((s) => ({ seat: s, amount: c.state === "folded" ? 240 : c.real ? Math.floor(480 / rowsOf.length / winnersOn(k).length) : win(s) })),
          handName: c.state === "folded" ? null : nameOf(winnersOn(k)[0]!, k - 1),
        })),
      },
    ],
    reveals: c.state === "folded" ? [] : seatsOf.map((s) => ({ seat: s, cards: cards.get(s)!, handNames: rowsOf.map((k) => nameOf(s, k - 1)), bestCards: rowsOf.map((k) => best(s, k - 1)) })),
  };
  const hand: Hand = {
    variant: c.variant,
    street: c.state === "turn" ? "PREFLOP" : c.state === "bets" ? "FLOP" : "RIVER",
    status: result ? "POST_HAND" : c.state === "turn" || c.state === "bets" ? "BETTING" : "RUNOUT",
    button: c.dealer ?? 2,
    sbSeat: 1,
    bbSeat: 2,
    boards: c.state === "turn" ? [[]] : c.state === "bets" ? (c.variant === "DBO" ? boards : [boards[0]!]).map((b) => b.slice(0, 3)) : two && !twice ? boards : [boards[0]!],
    currentBet: c.state === "turn" ? 2 : 0,
    potTotal: c.real ? 480 : 9600,
    pots: [{ amount: c.real ? 480 : 9600, eligible: seatsOf }],
    toAct: c.state === "turn" ? 1 : c.state === "bets" ? (c.acting ?? 2) : null,
    seats: seatsOf.map((s) => {
      const mine = cards.get(s)!;
      const shown = c.state === "runout" || (c.state === "result" && s !== 1);
      const part = c.state === "bets" && s % 3 === 0 && s !== (c.acting ?? 2) ? { folded: true, cardCount: 0 } : c.state === "folded" && s !== 1 ? { folded: true, shownCards: s % 3 === 0 ? mine.slice(0, 1) : mine } : {};
      return handSeat(s, {
        stack: stack(s),
        cardCount: hole,
        cards: s === 1 || shown ? mine : null,
        shown: shown && s !== 1,
        allIn: c.state === "runout",
        // Every label a seat can carry after acting, beside every bet.
        lastAction: c.state === "bets" && s !== (c.acting ?? 2) ? (["CALL", "RAISE", "BET"] as const)[s % 3]! : null,
        streetContribution: c.state === "runout" || c.state === "bets" ? (c.bet ?? (c.real ? 125 : 12500)) : c.state === "turn" && s === 2 ? 2 : 0,
        ...part,
      });
    }),
    result: result ? showdownResult : null,
    secondRun: twice && c.state === "result" ? [boards[1]!] : null,
    rabbit: null,
    bombPot: false,
    bounty: c.bounty && result ? { winner: 1, total: 35 } : null,
  };
  const longNames = ["Ari", "riverbend_2410", "Theo", "Samantha Rao", "Priya", "Maximilian W", "Raj", "Leo", "Ollie"];
  const pair = two && c.state !== "turn";
  return {
    ...base,
    name: c.tableName ?? base.name,
    config: { ...base.config, variant: c.variant, maxSeats: c.seats, ...(c.smallBlind ? { smallBlind: c.smallBlind, bigBlind: 2 * c.smallBlind } : {}) },
    ...(c.smallBlind ? { blinds: { ...base.blinds, smallBlind: c.smallBlind, bigBlind: 2 * c.smallBlind, nextLevelAt: NOW + (18 * 60 + 12) * 1000 } } : {}),
    seats: seatsOf.map((s) => ({ seat: s, player: { ...player(s, { stack: stack(s), ...(c.sittingOut && s === 1 ? { status: "SITTING_OUT" as const } : {}), ...(c.offline && s !== 1 ? { connected: false } : {}) }), nickname: longNames[s - 1]! } })),
    hand,
    turn: c.state === "turn" || c.state === "bets" ? { seat: c.state === "bets" ? (c.acting ?? 2) : 1, deadline: NOW + 18_000, timeBank: false } : null,
    legal: c.state === "turn" ? SCREENS[c.variant === "NLHE" ? "V1cNLHETurn" : "V1PLOTurn"]!.view.legal : null,
    nextHandAt: result ? NOW + 4_000 : null,
    you: { ...base.you, handLabel: c.state === "turn" ? (c.real ? madeHandName(use, cards.get(1)! as Card[], []) : "Pair of aces") : pair ? `Board 1: ${nameOf(1, 0)} · Board 2: ${nameOf(1, 1)}` : nameOf(1, 0), handBest: result || c.state === "turn" ? null : c.state === "bets" ? [best(1)] : pair ? [best(1), best(1, 1)] : [best(1)] },
  };
}

/** /dev/screen/Layout?variant=PLO4&seats=9&state=result&rows=2&dealer=3 */
export function layoutCase(q: URLSearchParams): LayoutCase {
  return {
    variant: (q.get("variant") ?? "NLHE") as LayoutCase["variant"],
    seats: Number(q.get("seats") ?? 9),
    state: (q.get("state") ?? "result") as LayoutCase["state"],
    rows: q.get("rows") === "2" ? 2 : 1,
    dealer: Number(q.get("dealer") ?? 2),
    bounty: q.has("bounty"),
    real: q.has("real"),
    deal: Number(q.get("deal") ?? 7),
    ...(q.has("sb") ? { smallBlind: Number(q.get("sb")) } : {}),
    ...(q.has("name") ? { tableName: q.get("name")! } : {}),
    sittingOut: q.has("away"),
    offline: q.has("offline"),
    ...(q.has("acting") ? { acting: Number(q.get("acting")) } : {}),
    ...(q.has("bet") ? { bet: Number(q.get("bet")) } : {}),
  };
}
