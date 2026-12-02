/**
 * Hand state machine for the board-game family (game-rules.md §5–§12, §15.6, §17).
 * Pure: every function returns new state; inputs are never mutated. All randomness comes from the injected Rng.
 */
import { canonicalDeck, type Card } from "./cards";
import { deckFits } from "./deal";
import { bestFive, bestHandValue, describeHand } from "./evaluator";
import { buildPots, splitAmount } from "./pots";
import { shuffle, type Rng } from "./rng";
import type {
  ActionType,
  AwardedPot,
  DomainEvent,
  HandInput,
  HandModifiers,
  HandState,
  LegalActions,
  PortionAward,
  Reveal,
  RuleErrorCode,
  SeatInput,
  SeatState,
  SetupErrorCode,
  Started,
  TableConfig,
  Transition,
} from "./types";
import { ENABLED_VARIANTS, STREET_ORDER, VARIANTS, type Street } from "./variants";

export const ENGINE_VERSION = "0.1.0";

const isPosInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;
const isNonNegInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

function setupError(code: SetupErrorCode, message: string): Started {
  return { ok: false, error: { code, message } };
}

function ruleError(code: RuleErrorCode, message: string): Transition {
  return { ok: false, error: { code, message } };
}

function pub(type: string, payload: Record<string, unknown>): DomainEvent {
  return { type, visibility: "PUBLIC", payload };
}

function cloneState(s: HandState): HandState {
  return {
    ...s,
    seats: s.seats.map((x) => ({ ...x, holeCards: [...x.holeCards] })),
    burns: [...s.burns],
    boards: s.boards.map((b) => [...b]),
    uncalled: s.uncalled.map((u) => ({ ...u })),
  };
}

/** Seats in clockwise order starting with the first seat after `seat` (wrapping; `seat` itself comes last if present). */
function clockwiseAfter(s: HandState, seat: number): SeatState[] {
  const i = s.seats.findIndex((x) => x.seat > seat);
  const start = i === -1 ? 0 : i;
  return [...s.seats.slice(start), ...s.seats.slice(0, start)];
}

function seatOf(s: HandState, seat: number): SeatState | undefined {
  return s.seats.find((x) => x.seat === seat);
}

/** Next button: the first eligible seat clockwise after the previous button (game-rules.md §5.2). */
export function nextButton(eligibleSeats: readonly number[], previousButton: number | null): number {
  if (eligibleSeats.length === 0) throw new RangeError("nextButton needs at least one seat");
  const sorted = [...eligibleSeats].sort((a, b) => a - b);
  if (previousButton === null) return sorted[0]!;
  return sorted.find((x) => x > previousButton) ?? sorted[0]!;
}

export function newHand(config: TableConfig, modifiers: HandModifiers, seatsIn: readonly SeatInput[], buttonSeat: number, rng: Rng): Started {
  if (!ENABLED_VARIANTS.includes(config.variant)) return setupError("VARIANT_NOT_ENABLED", `${config.variant} is not enabled in engine ${ENGINE_VERSION}`);
  const variant = VARIANTS[config.variant];
  if (!isPosInt(config.smallBlind) || !isPosInt(config.bigBlind) || config.bigBlind < config.smallBlind || !isNonNegInt(config.ante)) {
    return setupError("BAD_CONFIG", "blinds must be positive integers with bigBlind >= smallBlind; ante a non-negative integer");
  }
  for (const key of ["bombPot", "ritAllowed", "bounty72", "jackpotDrop"] as const) {
    if (modifiers[key] !== undefined && modifiers[key] !== false) return setupError("UNSUPPORTED_MODIFIER", `${key} arrives in a later phase`);
  }
  const boardsCount = modifiers.boards ?? variant.boards;
  if (!isPosInt(boardsCount)) return setupError("BAD_MODIFIER", "boards must be a positive integer");

  if (seatsIn.length < 2) return setupError("NOT_ENOUGH_PLAYERS", "a hand needs at least two dealt-in seats");
  const seatNums = seatsIn.map((x) => x.seat);
  if (new Set(seatNums).size !== seatNums.length || seatsIn.some((x) => !isPosInt(x.seat) || !isPosInt(x.stack))) {
    return setupError("BAD_SEATS", "seats must be distinct positive integers with positive integer stacks");
  }
  if (!seatNums.includes(buttonSeat)) return setupError("BAD_BUTTON", "the button must be a dealt-in seat");
  if (!deckFits(variant, seatsIn.length, boardsCount, 1)) return setupError("DECK_CAPACITY", "not enough cards for this many players and boards");

  const sorted = [...seatsIn].sort((a, b) => a.seat - b.seat);
  const headsUp = sorted.length === 2;
  const bi = sorted.findIndex((x) => x.seat === buttonSeat);
  const dealOrder = [...sorted.slice(bi + 1), ...sorted.slice(0, bi + 1)].map((x) => x.seat);
  const sbSeat = headsUp ? buttonSeat : dealOrder[0]!;
  const bbSeat = headsUp ? dealOrder[0]! : dealOrder[1]!;

  const extra = modifiers.extraBlindPosts ?? [];
  for (const seat of extra) {
    if (!seatNums.includes(seat) || seat === sbSeat || seat === bbSeat) return setupError("BAD_MODIFIER", `extra blind post for seat ${seat} is not allowed`);
  }

  const deck = shuffle(rng, canonicalDeck());
  const s: HandState = {
    engineVersion: ENGINE_VERSION,
    config: { ...config },
    handUse: variant.handUse,
    holeCardCount: variant.holeCards,
    boardsCount,
    button: buttonSeat,
    sbSeat,
    bbSeat,
    seats: sorted.map((x) => ({
      seat: x.seat,
      startingStack: x.stack,
      stack: x.stack,
      holeCards: [],
      folded: false,
      allIn: false,
      streetContribution: 0,
      totalContribution: 0,
      hasActed: false,
      lastActionBet: 0,
      lastAction: null,
      shown: false,
      mucked: false,
    })),
    deck,
    deckIndex: 0,
    burns: [],
    boards: Array.from({ length: boardsCount }, () => []),
    street: "PREFLOP",
    status: "BETTING",
    toAct: null,
    currentBet: config.bigBlind,
    lastFullRaiseSize: config.bigBlind,
    streetAggressor: null,
    showdownAggressor: null,
    allInRunout: false,
    uncalled: [],
    result: null,
  };

  const events: DomainEvent[] = [
    pub("HAND_STARTED", {
      engineVersion: ENGINE_VERSION,
      variant: config.variant,
      config: { ...config },
      modifiers: { boards: boardsCount, extraBlindPosts: [...extra] },
      button: buttonSeat,
      sbSeat,
      bbSeat,
      seats: sorted.map((x) => ({ seat: x.seat, stack: x.stack })),
    }),
  ];

  for (let k = 0; k < variant.holeCards; k++) {
    for (const seat of dealOrder) seatOf(s, seat)!.holeCards.push(deck[s.deckIndex++]!);
  }

  const post = (seat: number, amount: number, kind: string, live: boolean) => {
    const st = seatOf(s, seat)!;
    const paid = Math.min(amount, st.stack);
    if (paid <= 0) return;
    st.stack -= paid;
    st.totalContribution += paid;
    if (live) st.streetContribution += paid;
    st.allIn = st.stack === 0;
    events.push(pub("FORCED_BET_POSTED", { seat, kind, amount: paid, allIn: st.allIn }));
  };
  if (config.ante > 0) for (const seat of dealOrder) post(seat, config.ante, "ANTE", false);
  post(sbSeat, config.smallBlind, "SB", true);
  post(bbSeat, config.bigBlind, "BB", true);
  for (const seat of extra) post(seat, config.bigBlind, "EXTRA_BB", true);

  for (const seat of dealOrder) {
    events.push({ type: "HOLE_CARDS_DEALT", visibility: "SEAT_PRIVATE", seat, payload: { seat, cards: [...seatOf(s, seat)!.holeCards] } });
  }

  progress(s, events, bbSeat);
  return { ok: true, state: s, events };
}

function potTotal(s: HandState): number {
  return s.seats.reduce((a, x) => a + x.totalContribution, 0);
}

function othersCanRespond(s: HandState, seat: number): boolean {
  return s.seats.some((o) => o.seat !== seat && !o.folded && !o.allIn);
}

function needsAction(s: HandState, st: SeatState): boolean {
  if (st.folded || st.allIn) return false;
  if (st.streetContribution < s.currentBet) return true;
  return !st.hasActed && othersCanRespond(s, st.seat);
}

export function legalActions(state: HandState, seat: number): LegalActions | null {
  if (state.status !== "BETTING" || state.toAct !== seat) return null;
  const st = seatOf(state, seat);
  if (!st) return null;
  const toCallRaw = state.currentBet - st.streetContribution;
  const canCheck = toCallRaw <= 0;
  const callAmount = canCheck ? 0 : Math.min(toCallRaw, st.stack);
  const reopened = !st.hasActed || state.currentBet - st.lastActionBet >= state.lastFullRaiseSize;
  const canRaise = st.stack > Math.max(0, toCallRaw) && othersCanRespond(state, seat) && reopened;
  const allInTo = st.streetContribution + st.stack;
  const pot = potTotal(state);
  let raise: LegalActions["raise"] = null;
  if (canRaise) {
    const kind = state.currentBet === 0 ? "BET" : "RAISE";
    const minTo = kind === "BET" ? state.config.bigBlind : state.currentBet + state.lastFullRaiseSize;
    const potCap = state.currentBet + pot + Math.max(0, toCallRaw);
    const maxTo = VARIANTS[state.config.variant].betting === "POT_LIMIT" ? Math.min(allInTo, potCap) : allInTo;
    raise = { kind, min: Math.min(minTo, maxTo), max: maxTo };
  }
  return {
    seat,
    canFold: true,
    canCheck,
    callAmount,
    raise,
    allInTo,
    potTotal: pot,
    currentBet: state.currentBet,
    streetContribution: st.streetContribution,
    stack: st.stack,
    bigBlind: state.config.bigBlind,
  };
}

export function pendingInputs(state: HandState): { seat: number; kind: "ACTION" }[] {
  return state.status === "BETTING" && state.toAct !== null ? [{ seat: state.toAct, kind: "ACTION" }] : [];
}

export function isSettled(state: HandState): boolean {
  return state.status !== "BETTING";
}

const ACTIONS: readonly ActionType[] = ["FOLD", "CHECK", "CALL", "BET", "RAISE", "ALL_IN"];

export function apply(state: HandState, input: HandInput): Transition {
  switch (input?.type) {
    case "ACTION":
    case "TIMEOUT":
      return applyAction(state, input);
    case "CLOSE_HAND": {
      if (state.status === "BETTING") return ruleError("HAND_IN_PROGRESS", "the hand is still being played");
      if (state.status === "CLOSED") return ruleError("HAND_COMPLETE", "the hand is already closed");
      const s = cloneState(state);
      s.status = "CLOSED";
      return { ok: true, state: s, events: [pub("HAND_CLOSED", { stacks: s.seats.map((x) => ({ seat: x.seat, stack: x.stack })) })] };
    }
    case "DISCARD":
    case "RIT_VOTE":
    case "SHOW_CARDS":
    case "RABBIT_HUNT":
      return ruleError("NOT_OFFERED", `${input.type} is not offered in engine ${ENGINE_VERSION}`);
    default:
      return ruleError("ILLEGAL_ACTION", "unknown input");
  }
}

function applyAction(state: HandState, input: Extract<HandInput, { type: "ACTION" | "TIMEOUT" }>): Transition {
  if (state.status !== "BETTING") return ruleError("HAND_COMPLETE", "the hand is over");
  const before = seatOf(state, input.seat);
  if (!before) return ruleError("UNKNOWN_SEAT", `seat ${input.seat} is not in this hand`);
  if (state.toAct !== input.seat) return ruleError("NOT_YOUR_TURN", `it is seat ${state.toAct}'s turn`);
  const legal = legalActions(state, input.seat)!;

  let action: ActionType;
  let raiseTo: number | undefined;
  const timeout = input.type === "TIMEOUT";
  if (timeout) {
    action = legal.canCheck ? "CHECK" : "FOLD";
  } else {
    if (!ACTIONS.includes(input.action)) return ruleError("ILLEGAL_ACTION", "unknown action");
    action = input.action;
    if (action === "ALL_IN") {
      if (legal.allInTo <= state.currentBet) action = "CALL";
      else if (!legal.raise) return ruleError("ILLEGAL_ACTION", "raising is not open for this seat; call or fold");
      else if (legal.allInTo > legal.raise.max) return ruleError("BAD_AMOUNT", "all-in exceeds the maximum");
      else {
        action = legal.raise.kind;
        raiseTo = legal.allInTo;
      }
    } else if (action === "CHECK" && !legal.canCheck) return ruleError("ILLEGAL_ACTION", "cannot check facing a bet");
    else if (action === "CALL" && legal.canCheck) return ruleError("ILLEGAL_ACTION", "nothing to call; check instead");
    else if (action === "BET" || action === "RAISE") {
      if (!legal.raise || legal.raise.kind !== action) return ruleError("ILLEGAL_ACTION", `${action} is not allowed now`);
      const amt = input.amount;
      if (typeof amt !== "number" || !Number.isInteger(amt) || amt < legal.raise.min || amt > legal.raise.max) {
        return ruleError("BAD_AMOUNT", `${action} must be a whole number from ${legal.raise.min} to ${legal.raise.max}`);
      }
      raiseTo = amt;
    }
  }

  const s = cloneState(state);
  const st = seatOf(s, input.seat)!;
  const events: DomainEvent[] = [];
  const context = {
    street: s.street,
    potBefore: legal.potTotal,
    amountToCall: legal.callAmount,
    stackBefore: st.stack,
    boards: s.boards.map((b) => [...b]),
    activeSeats: s.seats.filter((x) => !x.folded).map((x) => x.seat),
  };

  if (action === "FOLD") {
    st.folded = true;
  } else if (action === "CALL") {
    const pay = legal.callAmount;
    st.stack -= pay;
    st.streetContribution += pay;
    st.totalContribution += pay;
    st.allIn = st.stack === 0;
  } else if (action === "BET" || action === "RAISE") {
    const to = raiseTo!;
    const pay = to - st.streetContribution;
    st.stack -= pay;
    st.streetContribution = to;
    st.totalContribution += pay;
    st.allIn = st.stack === 0;
    const increment = to - s.currentBet;
    if (increment >= s.lastFullRaiseSize) s.lastFullRaiseSize = increment;
    s.currentBet = to;
    s.streetAggressor = st.seat;
  }
  st.hasActed = true;
  st.lastActionBet = s.currentBet;
  st.lastAction = st.allIn && action !== "FOLD" && action !== "CHECK" ? "ALL_IN" : action;

  const payload: Record<string, unknown> = { seat: st.seat, action, allIn: st.allIn, timeout, context };
  if (raiseTo !== undefined) payload.amount = raiseTo;
  else if (action === "CALL") payload.amount = legal.callAmount;
  events.push(pub("ACTION_TAKEN", payload));

  progress(s, events, st.seat);
  return { ok: true, state: s, events };
}

/** Moves the hand forward until a seat must act or the hand settles. Mutates the (already cloned) state. */
function progress(s: HandState, events: DomainEvent[], after: number): void {
  let from = after;
  for (;;) {
    const live = s.seats.filter((x) => !x.folded);
    if (live.length === 1) {
      finishByFold(s, events, live[0]!);
      return;
    }
    const next = clockwiseAfter(s, from).find((x) => needsAction(s, x));
    if (next) {
      s.toAct = next.seat;
      return;
    }
    // Betting round complete.
    s.toAct = null;
    returnUncalled(s, events);
    s.showdownAggressor = s.streetAggressor;
    s.streetAggressor = null;
    for (const x of s.seats) {
      x.streetContribution = 0;
      x.hasActed = false;
      x.lastActionBet = 0;
      x.lastAction = null;
    }
    s.currentBet = 0;
    s.lastFullRaiseSize = s.config.bigBlind;
    if (s.street === "RIVER") {
      showdown(s, events);
      return;
    }
    const canAct = live.filter((x) => !x.allIn).length;
    if (canAct >= 2) {
      dealStreet(s, events, nextStreet(s.street));
      from = s.button;
      continue;
    }
    s.allInRunout = true;
    for (let st: Street = s.street; st !== "RIVER"; ) {
      st = nextStreet(st);
      dealStreet(s, events, st);
    }
    showdown(s, events);
    return;
  }
}

function nextStreet(street: Street): Street {
  return STREET_ORDER[STREET_ORDER.indexOf(street) + 1]!;
}

function dealStreet(s: HandState, events: DomainEvent[], street: Street): void {
  const spec = VARIANTS[s.config.variant].boardStreets.find((b) => b.street === street)!;
  for (let b = 0; b < s.boardsCount; b++) {
    for (let k = 0; k < spec.burn; k++) s.burns.push(s.deck[s.deckIndex++]!);
    const cards: Card[] = [];
    for (let k = 0; k < spec.cards; k++) cards.push(s.deck[s.deckIndex++]!);
    s.boards[b]!.push(...cards);
    events.push(pub("STREET_DEALT", { run: 1, board: b + 1, street, cards }));
  }
  s.street = street;
}

function returnUncalled(s: HandState, events: DomainEvent[]): void {
  const sorted = [...s.seats].sort((a, b) => b.totalContribution - a.totalContribution);
  const top = sorted[0]!;
  const second = sorted[1]?.totalContribution ?? 0;
  const diff = top.totalContribution - second;
  if (diff <= 0) return;
  top.stack += diff;
  top.totalContribution -= diff;
  top.streetContribution = Math.max(0, top.streetContribution - diff);
  top.allIn = top.stack === 0;
  s.uncalled.push({ seat: top.seat, amount: diff });
  events.push(pub("UNCALLED_RETURNED", { seat: top.seat, amount: diff }));
}

function potsFromContributions(s: HandState) {
  return buildPots(s.seats.map((x) => ({ seat: x.seat, contribution: x.totalContribution, folded: x.folded, allIn: x.allIn })));
}

/** Seats ordered for odd chips: first seat clockwise from the button (game-rules.md §12.3). */
function oddChipOrder(s: HandState, seats: readonly number[]): number[] {
  const order = clockwiseAfter(s, s.button).map((x) => x.seat);
  return [...seats].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

function award(s: HandState, events: DomainEvent[], potIndex: number, amount: number, run: number, board: number, winners: number[], handName: string | null): PortionAward {
  const ordered = oddChipOrder(s, winners);
  const parts = splitAmount(amount, ordered.length);
  const shares = ordered.map((seat, i) => ({ seat, amount: parts[i]! }));
  for (const sh of shares) seatOf(s, sh.seat)!.stack += sh.amount;
  events.push(pub("POT_AWARDED", { pot: potIndex, run, board, amount, winners: ordered, shares, handName }));
  return { run, board, amount, winners: ordered, shares, handName };
}

function settle(s: HandState, events: DomainEvent[], result: Omit<NonNullable<HandState["result"]>, "uncalled">): void {
  s.toAct = null;
  s.status = "POST_HAND";
  s.result = { ...result, uncalled: s.uncalled.map((u) => ({ ...u })) };
  events.push(pub("HAND_SETTLED", { stacks: s.seats.map((x) => ({ seat: x.seat, stack: x.stack })) }));
}

function finishByFold(s: HandState, events: DomainEvent[], winner: SeatState): void {
  returnUncalled(s, events);
  const pots = potsFromContributions(s);
  const awarded: AwardedPot[] = [];
  for (let i = pots.length - 1; i >= 0; i--) {
    const pot = pots[i]!;
    awarded.unshift({ index: i, amount: pot.amount, eligible: pot.eligible, portions: [award(s, events, i, pot.amount, 1, 1, [winner.seat], null)] });
  }
  settle(s, events, { endedBy: "FOLD", pots: awarded, reveals: [], mucks: [] });
}

function showdown(s: HandState, events: DomainEvent[]): void {
  const live = s.seats.filter((x) => !x.folded);
  const values = new Map<number, number[]>(live.map((x) => [x.seat, s.boards.map((b) => bestHandValue(s.handUse, x.holeCards, b))]));
  const pots = potsFromContributions(s);

  const firstSeat = s.showdownAggressor !== null && live.some((x) => x.seat === s.showdownAggressor) ? s.showdownAggressor : clockwiseAfter(s, s.button).find((x) => !x.folded)!.seat;
  const startIdx = live.findIndex((x) => x.seat === firstSeat);
  const order = [...live.slice(startIdx), ...live.slice(0, startIdx)];

  const bestShown = new Map<string, number>();
  const reveals: Reveal[] = [];
  const mucks: number[] = [];
  for (const st of order) {
    const v = values.get(st.seat)!;
    const canWin = pots.some((p, pi) => p.eligible.includes(st.seat) && v.some((val, b) => val >= (bestShown.get(`${pi}:${b}`) ?? -1)));
    if (s.allInRunout || reveals.length === 0 || canWin) {
      st.shown = true;
      const names = v.map(describeHand);
      const bestCards = s.boards.map((b) => bestFive(s.handUse, st.holeCards, b));
      reveals.push({ seat: st.seat, cards: [...st.holeCards], values: [...v], handNames: names, bestCards });
      events.push(pub("SHOWDOWN_REVEAL", { seat: st.seat, cards: [...st.holeCards], values: [...v], handNames: names }));
      pots.forEach((p, pi) => {
        if (!p.eligible.includes(st.seat)) return;
        v.forEach((val, b) => bestShown.set(`${pi}:${b}`, Math.max(bestShown.get(`${pi}:${b}`) ?? -1, val)));
      });
    } else {
      st.mucked = true;
      mucks.push(st.seat);
      events.push(pub("SHOWDOWN_MUCK", { seat: st.seat }));
    }
  }

  const awarded: AwardedPot[] = [];
  for (let i = pots.length - 1; i >= 0; i--) {
    const pot = pots[i]!;
    const contenders = pot.eligible.filter((seat) => seatOf(s, seat)!.shown);
    const pool = contenders.length > 0 ? contenders : pot.eligible;
    const portions: PortionAward[] = [];
    const runShares = splitAmount(pot.amount, 1);
    runShares.forEach((runAmount, r) => {
      splitAmount(runAmount, s.boardsCount).forEach((amount, b) => {
        const best = Math.max(...pool.map((seat) => values.get(seat)![b]!));
        const winners = pool.filter((seat) => values.get(seat)![b] === best);
        portions.push(award(s, events, i, amount, r + 1, b + 1, winners, describeHand(best)));
      });
    });
    awarded.unshift({ index: i, amount: pot.amount, eligible: pot.eligible, portions });
  }
  settle(s, events, { endedBy: "SHOWDOWN", pots: awarded, reveals, mucks });
}
