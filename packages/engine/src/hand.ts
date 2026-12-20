/**
 * Hand state machine for the board-game family (game-rules.md §5–§12, §15, §16, §17).
 * Pure: every function returns new state; inputs are never mutated. All randomness comes from the injected Rng.
 */
import { canonicalDeck, rankValue, type Card } from "./cards";
import { deckFits } from "./deal";
import { bestFive, bestHandValue, describeHand } from "./evaluator";
import { buildPots, splitAmount, type Pot } from "./pots";
import { shuffle, type Rng } from "./rng";
import type {
  ActionType,
  ApplyOptions,
  AppliedModifiers,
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

export const ENGINE_VERSION = "0.5.0";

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
    seats: s.seats.map((x) => ({ ...x, holeCards: [...x.holeCards], shownCards: [...x.shownCards] })),
    burns: [...s.burns],
    boards: s.boards.map((b) => [...b]),
    secondRun: s.secondRun ? s.secondRun.map((b) => [...b]) : null,
    ritVotes: s.ritVotes ? s.ritVotes.map((v) => ({ ...v })) : null,
    rabbit: s.rabbit ? s.rabbit.map((b) => [...b]) : null,
    uncalled: s.uncalled.map((u) => ({ ...u })),
    runout: s.runout ? { ...s.runout, shared: s.runout.shared.map((b) => [...b]) } : null,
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

function applyModifiers(m: HandModifiers): AppliedModifiers | string {
  if (m.bombPot !== undefined && !isPosInt(m.bombPot?.amount)) return "bombPot.amount must be a positive integer";
  if (m.bounty72 !== undefined && !isPosInt(m.bounty72?.amount)) return "bounty72.amount must be a positive integer";
  if (m.jackpotDrop !== undefined && !isPosInt(m.jackpotDrop?.amount)) return "jackpotDrop.amount must be a positive integer";
  for (const k of ["ritAllowed", "revealAllIn", "rabbitHunt", "showCards"] as const) if (m[k] !== undefined && typeof m[k] !== "boolean") return `${k} must be a boolean`;
  if (m.badBeat !== undefined && (!isPosInt(m.badBeat?.minValue) || !isPosInt(m.badBeat?.minDealtIn))) return "badBeat needs positive integers minValue and minDealtIn";
  return {
    bombPot: m.bombPot?.amount ?? 0,
    ritAllowed: m.ritAllowed ?? false,
    bounty72: m.bounty72?.amount ?? 0,
    jackpotDrop: m.jackpotDrop?.amount ?? 0,
    revealAllIn: m.revealAllIn ?? false,
    rabbitHunt: m.rabbitHunt ?? false,
    showCards: m.showCards ?? true,
    badBeatMinValue: m.badBeat?.minValue ?? 0,
    badBeatMinDealtIn: m.badBeat?.minDealtIn ?? 0,
  };
}

export function newHand(config: TableConfig, modifiers: HandModifiers, seatsIn: readonly SeatInput[], buttonSeat: number, rng: Rng): Started {
  if (!ENABLED_VARIANTS.includes(config.variant)) return setupError("VARIANT_NOT_ENABLED", `${config.variant} is not enabled in engine ${ENGINE_VERSION}`);
  const variant = VARIANTS[config.variant];
  if (!isPosInt(config.smallBlind) || !isPosInt(config.bigBlind) || config.bigBlind < config.smallBlind || !isNonNegInt(config.ante)) {
    return setupError("BAD_CONFIG", "blinds must be positive integers with bigBlind >= smallBlind; ante a non-negative integer");
  }
  const mods = applyModifiers(modifiers);
  if (typeof mods === "string") return setupError("BAD_MODIFIER", mods);
  if (mods.bounty72 > 0 && !variant.bountyEligible) return setupError("BAD_MODIFIER", `the 7-2 game does not apply to ${config.variant}`);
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
  const bomb = mods.bombPot > 0;

  const extra = modifiers.extraBlindPosts ?? [];
  if (bomb && extra.length > 0) return setupError("BAD_MODIFIER", "a bomb pot has no blinds, so no extra blind posts");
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
      shownCards: [],
      discarded: null,
    })),
    deck,
    deckIndex: 0,
    burns: [],
    modifiers: mods,
    boards: Array.from({ length: boardsCount }, () => []),
    secondRun: null,
    ritVotes: null,
    rabbit: null,
    bounty: null,
    street: "PREFLOP",
    status: "BETTING",
    toAct: null,
    currentBet: bomb ? 0 : config.bigBlind,
    lastFullRaiseSize: config.bigBlind,
    streetAggressor: null,
    showdownAggressor: null,
    allInRunout: false,
    runout: null,
    uncalled: [],
    result: null,
    held: null,
  };

  const events: DomainEvent[] = [
    pub("HAND_STARTED", {
      engineVersion: ENGINE_VERSION,
      variant: config.variant,
      config: { ...config },
      modifiers: { boards: boardsCount, extraBlindPosts: [...extra], ...mods },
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
  if (bomb) {
    // Bomb pot (§15.2): everyone posts the same dead amount; short stacks are all-in. No blinds, no ante.
    for (const seat of dealOrder) post(seat, mods.bombPot, "BOMB", false);
  } else {
    if (config.ante > 0) for (const seat of dealOrder) post(seat, config.ante, "ANTE", false);
    post(sbSeat, config.smallBlind, "SB", true);
    post(bbSeat, config.bigBlind, "BB", true);
    for (const seat of extra) post(seat, config.bigBlind, "EXTRA_BB", true);
  }

  for (const seat of dealOrder) {
    events.push({ type: "HOLE_CARDS_DEALT", visibility: "SEAT_PRIVATE", seat, payload: { seat, cards: [...seatOf(s, seat)!.holeCards] } });
  }

  if (bomb) {
    // Preflop betting is skipped: the flop comes at once (after the discard, if the variant has one) and the first
    // live seat left of the button acts.
    if (variant.discard) startDiscard(s, events);
    else {
      dealStreet(s, events, "FLOP");
      progress(s, events, buttonSeat, false);
    }
  } else {
    progress(s, events, bbSeat, false);
  }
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

/** Inputs the hand is waiting for: one seat's action, run-it-twice votes, or discards. */
export function pendingInputs(state: HandState): { seat: number; kind: "ACTION" | "RIT_VOTE" | "DISCARD" }[] {
  if (state.status === "BETTING" && state.toAct !== null) return [{ seat: state.toAct, kind: "ACTION" }];
  if (state.status === "RIT_DECISION") return (state.ritVotes ?? []).filter((v) => v.vote === null).map((v) => ({ seat: v.seat, kind: "RIT_VOTE" as const }));
  if (state.status === "DISCARD") return state.seats.filter((x) => !x.folded && x.discarded === null).map((x) => ({ seat: x.seat, kind: "DISCARD" as const }));
  return [];
}

export function isSettled(state: HandState): boolean {
  return state.status === "POST_HAND" || state.status === "CLOSED";
}

const ACTIONS: readonly ActionType[] = ["FOLD", "CHECK", "CALL", "BET", "RAISE", "ALL_IN"];

export function apply(state: HandState, input: HandInput, options: ApplyOptions = {}): Transition {
  const paced = options.paced === true;
  switch (input?.type) {
    case "ACTION":
      return applyAction(state, input, paced);
    case "TIMEOUT":
      if (state.status === "RIT_DECISION") return applyVote(state, input.seat, false, true);
      if (state.status === "DISCARD") {
        // §9: a timed-out seat discards the card it received in the last deal round.
        const st = seatOf(state, input.seat);
        return applyDiscard(state, input.seat, st ? st.holeCards[st.holeCards.length - 1]! : ("" as Card), true);
      }
      return applyAction(state, input, paced);
    case "RIT_VOTE":
      return applyVote(state, input.seat, input.vote, false);
    case "SHOW_CARDS":
      return applyShow(state, input.seat, input.cards);
    case "RABBIT_HUNT":
      return applyRabbit(state, input.seat);
    case "CLOSE_HAND": {
      if (state.status === "CLOSED") return ruleError("HAND_COMPLETE", "the hand is already closed");
      if (state.status !== "POST_HAND") return ruleError("HAND_IN_PROGRESS", "the hand is still being played");
      const s = cloneState(state);
      s.status = "CLOSED";
      return { ok: true, state: s, events: [pub("HAND_CLOSED", { stacks: s.seats.map((x) => ({ seat: x.seat, stack: x.stack })) })] };
    }
    case "DISCARD":
      return applyDiscard(state, input.seat, input.card, false);
    case "RUNOUT_NEXT":
      return applyRunoutNext(state, paced);
    case "CONTINUE":
      return applyContinue(state, paced);
    default:
      return ruleError("ILLEGAL_ACTION", "unknown input");
  }
}

function applyAction(state: HandState, input: Extract<HandInput, { type: "ACTION" | "TIMEOUT" }>, paced: boolean): Transition {
  if (state.status !== "BETTING") return ruleError(isSettled(state) ? "HAND_COMPLETE" : "NOT_OFFERED", "no betting action is expected now");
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

  if (paced) {
    s.toAct = null;
    s.held = { kind: "ACTION", seat: st.seat };
  } else progress(s, events, st.seat, false);
  return { ok: true, state: s, events };
}

/** Paced play (§10.4): goes on from the held moment. */
function applyContinue(state: HandState, paced: boolean): Transition {
  const held = state.held;
  if (!held) return ruleError(isSettled(state) ? "HAND_COMPLETE" : "NOT_OFFERED", "nothing is held");
  const s = cloneState(state);
  s.held = null;
  const events: DomainEvent[] = [];
  if (held.kind === "ACTION") progress(s, events, held.seat, paced);
  else if (held.kind === "BOARD") showdown(s, events, paced);
  else awardShowdown(s, events, held.reveals, held.mucks);
  return { ok: true, state: s, events };
}

/** Moves the hand forward until a seat must act, a decision is needed, or the hand settles. Mutates `s`. */
function progress(s: HandState, events: DomainEvent[], after: number, paced: boolean): void {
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
      showdown(s, events, paced);
      return;
    }
    // Pineapple (§9): after preflop betting, every live seat discards before the flop.
    if (s.street === "PREFLOP" && VARIANTS[s.config.variant].discard && live.some((x) => x.discarded === null)) {
      startDiscard(s, events);
      return;
    }
    const canAct = live.filter((x) => !x.allIn).length;
    if (canAct >= 2) {
      dealStreet(s, events, nextStreet(s.street));
      from = s.button;
      continue;
    }
    noMoreBetting(s, events);
    return;
  }
}

/** No more betting is possible: the rest of the board is dealt (after a run-it-twice decision if offered). */
function noMoreBetting(s: HandState, events: DomainEvent[]): void {
  const live = s.seats.filter((x) => !x.folded);
  s.allInRunout = true;
  if (s.modifiers.revealAllIn) revealAllLive(s, events);
  if (ritOffered(s)) {
    s.status = "RIT_DECISION";
    s.ritVotes = live.map((x) => ({ seat: x.seat, vote: null }));
    events.push(pub("RIT_OFFERED", { seats: live.map((x) => x.seat) }));
    return;
  }
  runout(s, events, 1);
}

function startDiscard(s: HandState, events: DomainEvent[]): void {
  s.status = "DISCARD";
  s.toAct = null;
  events.push(pub("DISCARD_STARTED", { seats: s.seats.filter((x) => !x.folded).map((x) => x.seat) }));
}

/**
 * Discard step (§9): simultaneous, any order; all-in seats discard too. The card is private to its owner and dead.
 * When the last discard is in, the flop is dealt and betting goes on (or the board runs out if betting is closed).
 */
function applyDiscard(state: HandState, seat: number, card: Card, byTimeout: boolean): Transition {
  if (state.status !== "DISCARD") return ruleError(isSettled(state) ? "HAND_COMPLETE" : "NOT_OFFERED", "no discard is expected now");
  const st = seatOf(state, seat);
  if (!st) return ruleError("UNKNOWN_SEAT", `seat ${seat} is not in this hand`);
  if (st.folded) return ruleError("NOT_OFFERED", "a folded seat does not discard");
  if (st.discarded !== null) return ruleError("ILLEGAL_ACTION", "this seat already discarded");
  if (!st.holeCards.includes(card)) return ruleError("BAD_CARD", "discard one of your own cards");
  const s = cloneState(state);
  const me = seatOf(s, seat)!;
  me.holeCards = me.holeCards.filter((c) => c !== card);
  me.discarded = card;
  const events: DomainEvent[] = [
    { type: "DISCARD_MADE", visibility: "SEAT_PRIVATE", seat, payload: { seat, card, byTimeout } },
    pub("DISCARD_DONE", { seat, byTimeout }),
  ];
  const live = s.seats.filter((x) => !x.folded);
  if (live.every((x) => x.discarded !== null)) {
    s.status = "BETTING";
    if (live.filter((x) => !x.allIn).length >= 2) {
      dealStreet(s, events, "FLOP");
      progress(s, events, s.button, false);
    } else {
      noMoreBetting(s, events);
    }
  }
  return { ok: true, state: s, events };
}

function nextStreet(street: Street): Street {
  return STREET_ORDER[STREET_ORDER.indexOf(street) + 1]!;
}

/** Cards one complete runout of the remaining streets needs (burns included) across every board. */
function remainingRunCards(s: HandState): number {
  const spec = VARIANTS[s.config.variant].boardStreets;
  const from = STREET_ORDER.indexOf(s.street);
  return spec.filter((b) => STREET_ORDER.indexOf(b.street) > from).reduce((a, b) => a + (b.cards + b.burn) * s.boardsCount, 0);
}

/** §10.2: allowed, betting closed with an all-in, streets to come, and enough cards for a second runout. */
function ritOffered(s: HandState): boolean {
  if (!s.modifiers.ritAllowed || s.street === "RIVER") return false;
  const need = remainingRunCards(s);
  return need > 0 && s.deckIndex + 2 * need <= s.deck.length;
}

function revealAllLive(s: HandState, events: DomainEvent[]): void {
  const reveals = s.seats.filter((x) => !x.folded && !x.shown).map((x) => {
    x.shown = true;
    return { seat: x.seat, cards: [...x.holeCards] };
  });
  if (reveals.length) events.push(pub("HANDS_REVEALED", { reveals }));
}

function dealStreet(s: HandState, events: DomainEvent[], street: Street, run = 1, target: Card[][] = s.boards): void {
  const spec = VARIANTS[s.config.variant].boardStreets.find((b) => b.street === street)!;
  for (let b = 0; b < s.boardsCount; b++) {
    for (let k = 0; k < spec.burn; k++) s.burns.push(s.deck[s.deckIndex++]!);
    const cards: Card[] = [];
    for (let k = 0; k < spec.cards; k++) cards.push(s.deck[s.deckIndex++]!);
    target[b]!.push(...cards);
    events.push(pub("STREET_DEALT", { run, board: b + 1, street, cards }));
  }
  if (run === 1) s.street = street;
}

/**
 * Betting is closed: the remaining streets are dealt once, or twice after an agreed run it twice (§15.1), one street
 * per RUNOUT_NEXT so every player sees each card at the same moment (the server paces it). The cards come off the deck
 * in the same order as dealing them all at once: run 1's streets, then run 2's. On the river it goes to showdown.
 */
function runout(s: HandState, events: DomainEvent[], runs: 1 | 2): void {
  if (s.street === "RIVER") {
    showdown(s, events, false);
    return;
  }
  s.status = "RUNOUT";
  s.toAct = null;
  s.runout = { runs, run: 1, closedOn: s.street, shared: s.boards.map((b) => [...b]), run2Street: s.street };
  events.push(pub("RUNOUT_STARTED", { runs, from: s.street }));
}

function applyRunoutNext(state: HandState, paced: boolean): Transition {
  if (state.status !== "RUNOUT" || !state.runout || state.held) return ruleError(isSettled(state) ? "HAND_COMPLETE" : "NOT_OFFERED", "there is no runout to deal");
  const s = cloneState(state);
  const r = s.runout!;
  const events: DomainEvent[] = [];
  if (r.run === 1 && s.street !== "RIVER") {
    dealStreet(s, events, nextStreet(s.street), 1);
    if ((s.street as Street) === "RIVER" && r.runs === 2) r.run = 2;
  } else {
    if (s.secondRun === null) s.secondRun = r.shared.map((b) => [...b]);
    r.run2Street = nextStreet(r.run2Street);
    dealStreet(s, events, r.run2Street, 2, s.secondRun);
  }
  const done = r.runs === 1 ? s.street === "RIVER" : r.run2Street === "RIVER";
  // The last card stays up for a moment before anyone's hand, or the winner, is known.
  if (done && paced) s.held = { kind: "BOARD" };
  else if (done) showdown(s, events, false);
  return { ok: true, state: s, events };
}

function applyVote(state: HandState, seat: number, vote: boolean, timeout: boolean): Transition {
  if (state.status !== "RIT_DECISION") return ruleError(isSettled(state) ? "HAND_COMPLETE" : "NOT_OFFERED", "run it twice is not being decided now");
  if (!seatOf(state, seat)) return ruleError("UNKNOWN_SEAT", `seat ${seat} is not in this hand`);
  const v = state.ritVotes!.find((x) => x.seat === seat);
  if (!v) return ruleError("NOT_OFFERED", "this seat is not in the pot");
  if (v.vote !== null) return ruleError("ALREADY_DONE", "this seat already voted");
  if (typeof vote !== "boolean") return ruleError("ILLEGAL_ACTION", "the vote must be yes or no");
  const s = cloneState(state);
  s.ritVotes!.find((x) => x.seat === seat)!.vote = vote;
  const events: DomainEvent[] = [pub("RIT_VOTED", { seat, vote, timeout })];
  // Unanimous yes runs twice; the first no (or timeout) decides on one run at once (RQ-18, RQ-45).
  const decided = !vote ? 1 : s.ritVotes!.every((x) => x.vote === true) ? 2 : null;
  if (decided === null) return { ok: true, state: s, events };
  s.status = "BETTING";
  events.push(pub("RIT_DECIDED", { runs: decided }));
  runout(s, events, decided);
  return { ok: true, state: s, events };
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

function potsFromContributions(s: HandState): Pot[] {
  return buildPots(s.seats.map((x) => ({ seat: x.seat, contribution: x.totalContribution, folded: x.folded, allIn: x.allIn })));
}

/** Seats ordered for odd chips: first seat clockwise from the button (game-rules.md §12.3). */
function oddChipOrder(s: HandState, seats: readonly number[]): number[] {
  const order = clockwiseAfter(s, s.button).map((x) => x.seat);
  return [...seats].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/**
 * Jackpot drop (§16.1): when the hand saw a flop (and is not a bomb pot), min(drop, main pot) leaves the main pot
 * before awarding. The chips are attributed to the main pot's contributors in proportion (floored; the remainder
 * one chip at a time in odd-chip order), so a session jackpot can be returned pro rata later (LEDG-006).
 */
function takeJackpotDrop(s: HandState, events: DomainEvent[], pots: Pot[]): NonNullable<HandState["result"]>["jackpotDrop"] {
  if (s.modifiers.jackpotDrop <= 0 || s.modifiers.bombPot > 0 || s.boards[0]!.length < 3 || pots.length === 0) return null;
  const main = pots[0]!;
  const amount = Math.min(s.modifiers.jackpotDrop, main.amount);
  if (amount <= 0) return null;
  const allInLevels = s.seats.filter((x) => !x.folded && x.allIn && x.totalContribution > 0).map((x) => x.totalContribution);
  const level = Math.min(Math.max(...s.seats.map((x) => x.totalContribution)), ...allInLevels);
  const parts = s.seats.map((x) => ({ seat: x.seat, c: Math.min(x.totalContribution, level) })).filter((x) => x.c > 0);
  const total = parts.reduce((a, x) => a + x.c, 0);
  const shares = parts.map((x) => ({ seat: x.seat, amount: Math.floor((amount * x.c) / total) }));
  let rest = amount - shares.reduce((a, x) => a + x.amount, 0);
  for (const seat of oddChipOrder(s, shares.map((x) => x.seat))) {
    if (rest === 0) break;
    shares.find((x) => x.seat === seat)!.amount += 1;
    rest -= 1;
  }
  pots[0] = { amount: main.amount - amount, eligible: main.eligible };
  const drop = { amount, shares: shares.filter((x) => x.amount > 0) };
  events.push(pub("JACKPOT_DROP", drop));
  return drop;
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
  payBounty(s, events);
}

function finishByFold(s: HandState, events: DomainEvent[], winner: SeatState): void {
  returnUncalled(s, events);
  const pots = potsFromContributions(s);
  const drop = takeJackpotDrop(s, events, pots);
  const awarded: AwardedPot[] = [];
  for (let i = pots.length - 1; i >= 0; i--) {
    const pot = pots[i]!;
    const portions = pot.amount > 0 ? [award(s, events, i, pot.amount, 1, 1, [winner.seat], null)] : [];
    awarded.unshift({ index: i, amount: pot.amount, eligible: pot.eligible, portions });
  }
  settle(s, events, { endedBy: "FOLD", pots: awarded, reveals: [], mucks: [], runs: 1, jackpotDrop: drop });
}

/** The board a portion is played on: run 1 is `boards`, run 2 is `secondRun`. */
function portionBoard(s: HandState, run: number, board: number): Card[] {
  return (run === 0 ? s.boards : s.secondRun!)[board]!;
}

/** Each live hand's value on every run and board (indexed run x boards + board). */
function liveValues(s: HandState): Map<number, number[]> {
  const B = s.boardsCount;
  const portions = (s.secondRun ? 2 : 1) * B;
  return new Map(s.seats.filter((x) => !x.folded).map((x) => [x.seat, Array.from({ length: portions }, (_, p) => bestHandValue(s.handUse, x.holeCards, portionBoard(s, Math.floor(p / B), p % B)))]));
}

/** Shows (or mucks) the live hands in order (§11.3), then awards the pots: in the same step, or after CONTINUE. */
function showdown(s: HandState, events: DomainEvent[], paced: boolean): void {
  s.status = "BETTING";
  s.runout = null;
  const live = s.seats.filter((x) => !x.folded);
  const B = s.boardsCount;
  const portionsCount = (s.secondRun ? 2 : 1) * B;
  const values = liveValues(s);
  const pots = potsFromContributions(s);

  const firstSeat = s.showdownAggressor !== null && live.some((x) => x.seat === s.showdownAggressor) ? s.showdownAggressor : clockwiseAfter(s, s.button).find((x) => !x.folded)!.seat;
  const startIdx = live.findIndex((x) => x.seat === firstSeat);
  const order = [...live.slice(startIdx), ...live.slice(0, startIdx)];

  const bestShown = new Map<string, number>();
  const reveals: Reveal[] = [];
  const mucks: number[] = [];
  for (const st of order) {
    const v = values.get(st.seat)!;
    const canWin = pots.some((p, pi) => p.eligible.includes(st.seat) && v.some((val, q) => val >= (bestShown.get(`${pi}:${q}`) ?? -1)));
    if (s.allInRunout || st.shown || reveals.length === 0 || canWin || couldBeBadBeat(s, st, v[0]!, portionsCount)) {
      st.shown = true;
      const names = v.map(describeHand);
      const bestCards = v.map((_, p) => bestFive(s.handUse, st.holeCards, portionBoard(s, Math.floor(p / B), p % B)));
      reveals.push({ seat: st.seat, cards: [...st.holeCards], values: [...v], handNames: names, bestCards });
      events.push(pub("SHOWDOWN_REVEAL", { seat: st.seat, cards: [...st.holeCards], values: [...v], handNames: names }));
      pots.forEach((p, pi) => {
        if (!p.eligible.includes(st.seat)) return;
        v.forEach((val, q) => bestShown.set(`${pi}:${q}`, Math.max(bestShown.get(`${pi}:${q}`) ?? -1, val)));
      });
    } else {
      st.mucked = true;
      mucks.push(st.seat);
      events.push(pub("SHOWDOWN_MUCK", { seat: st.seat }));
    }
  }
  if (paced) {
    s.status = "SHOWDOWN";
    s.held = { kind: "SHOWDOWN", reveals, mucks };
  } else awardShowdown(s, events, reveals, mucks);
}

/** Who wins each pot (§12), once the hands are shown. */
function awardShowdown(s: HandState, events: DomainEvent[], reveals: readonly Reveal[], mucks: readonly number[]): void {
  const runs = s.secondRun ? 2 : 1;
  const B = s.boardsCount;
  const values = liveValues(s);
  const pots = potsFromContributions(s);
  const drop = takeJackpotDrop(s, events, pots);
  const awarded: AwardedPot[] = [];
  for (let i = pots.length - 1; i >= 0; i--) {
    const pot = pots[i]!;
    const contenders = pot.eligible.filter((seat) => seatOf(s, seat)!.shown);
    const pool = contenders.length > 0 ? contenders : pot.eligible;
    const portions: PortionAward[] = [];
    if (pot.amount > 0) {
      splitAmount(pot.amount, runs).forEach((runAmount, r) => {
        splitAmount(runAmount, B).forEach((amount, b) => {
          const q = r * B + b;
          const best = Math.max(...pool.map((seat) => values.get(seat)![q]!));
          const winners = pool.filter((seat) => values.get(seat)![q] === best);
          portions.push(award(s, events, i, amount, r + 1, b + 1, winners, describeHand(best)));
        });
      });
    }
    awarded.unshift({ index: i, amount: pot.amount, eligible: pot.eligible, portions });
  }
  settle(s, events, { endedBy: "SHOWDOWN", pots: awarded, reveals: [...reveals], mucks: [...mucks], runs, jackpotDrop: drop });
}

/**
 * Bad beat jackpot (§16.2): a hand that meets the qualifier with both hole cards, in a hand that can qualify (one run,
 * one board, no bomb pot, enough dealt in), is always shown. Otherwise it would be auto-mucked whenever a better hand
 * showed first, and the jackpot would depend on showdown order (QA-01, audit 2026-12-09).
 */
function couldBeBadBeat(s: HandState, st: SeatState, value: number, portionsCount: number): boolean {
  const min = s.modifiers.badBeatMinValue ?? 0;
  if (min <= 0 || portionsCount !== 1 || s.modifiers.bombPot > 0 || s.seats.length < (s.modifiers.badBeatMinDealtIn ?? 0)) return false;
  if (value < min) return false;
  return s.handUse === "EXACTLY_TWO_PLUS_THREE" || st.holeCards.every((c) => bestFive(s.handUse, st.holeCards, portionBoard(s, 0, 0)).includes(c));
}

// ------------------------------------------------------------------ post-hand: show cards, rabbit hunt, 7-2 bounty

function applyShow(state: HandState, seat: number, cards: readonly Card[]): Transition {
  if (state.status !== "POST_HAND") return ruleError(state.status === "CLOSED" ? "HAND_COMPLETE" : "HAND_IN_PROGRESS", "cards can be shown once the hand is over");
  if (!state.modifiers.showCards) return ruleError("NOT_OFFERED", "showing cards is turned off at this table");
  const st = seatOf(state, seat);
  if (!st) return ruleError("UNKNOWN_SEAT", `seat ${seat} was not dealt in`);
  if (!Array.isArray(cards) || cards.length === 0 || new Set(cards).size !== cards.length) return ruleError("BAD_CARD", "choose one or more of your cards");
  if (cards.some((c) => !st.holeCards.includes(c))) return ruleError("BAD_CARD", "you can only show your own cards (never a discard)");
  const fresh = cards.filter((c) => !st.shown && !st.shownCards.includes(c));
  if (fresh.length === 0) return ruleError("ALREADY_DONE", "those cards are already showing");
  const s = cloneState(state);
  const me = seatOf(s, seat)!;
  me.shownCards = st.holeCards.filter((c) => me.shownCards.includes(c) || fresh.includes(c));
  const events: DomainEvent[] = [pub("CARDS_SHOWN", { seat, cards: fresh })];
  payBounty(s, events);
  return { ok: true, state: s, events };
}

/**
 * Rabbit hunt (§15.4): after a hand ended by folds before the board was complete, any dealt-in seat may see the
 * cards that would have come, from the real deck order with burns skipped (never shown). Informational only.
 */
function applyRabbit(state: HandState, seat: number): Transition {
  if (state.status !== "POST_HAND") return ruleError(state.status === "CLOSED" ? "HAND_COMPLETE" : "HAND_IN_PROGRESS", "rabbit hunting is for after the hand");
  if (!state.modifiers.rabbitHunt) return ruleError("NOT_OFFERED", "rabbit hunting is turned off at this table");
  if (!seatOf(state, seat)) return ruleError("UNKNOWN_SEAT", `seat ${seat} was not dealt in`);
  if (state.rabbit) return ruleError("ALREADY_DONE", "the rabbit was already hunted this hand");
  const missing = rabbitCards(state);
  if (!missing) return ruleError("NOT_OFFERED", "there are no board cards left to hunt");
  const s = cloneState(state);
  s.rabbit = missing;
  return { ok: true, state: s, events: [pub("RABBIT_DEALT", { requestedBy: seat, boards: missing.map((b) => [...b]) })] };
}

/** The cards the remaining streets would have dealt, per board; null when none remain or the deck is too short. */
export function rabbitCards(state: HandState): Card[][] | null {
  if (state.result?.endedBy !== "FOLD") return null;
  const spec = VARIANTS[state.config.variant].boardStreets;
  const dealt = state.boards[0]!.length;
  let seen = 0;
  const remaining = spec.filter((b) => {
    seen += b.cards;
    return seen > dealt;
  });
  if (remaining.length === 0) return null;
  let i = state.deckIndex;
  const out: Card[][] = Array.from({ length: state.boardsCount }, () => []);
  for (const st of remaining) {
    for (let b = 0; b < state.boardsCount; b++) {
      i += st.burn;
      for (let k = 0; k < st.cards; k++) {
        if (i >= state.deck.length) return null;
        out[b]!.push(state.deck[i++]!);
      }
    }
  }
  return out;
}

/**
 * 7-2 game (§15.3): a seat holding exactly a 7 and a 2 that won every portion of the main pot alone and has shown
 * both cards (at showdown, or afterwards with Show cards) collects the bounty from every other dealt-in seat,
 * capped at each payer's stack. Paid once per hand.
 */
function payBounty(s: HandState, events: DomainEvent[]): void {
  const amount = s.modifiers.bounty72;
  if (amount <= 0 || s.bounty || !s.result) return;
  const main = s.result.pots[0];
  if (!main || main.portions.length === 0) return;
  for (const st of s.seats) {
    if (st.folded || st.holeCards.length !== 2) continue;
    const ranks = st.holeCards.map(rankValue).sort((a, b) => a - b);
    if (ranks[0] !== 2 || ranks[1] !== 7) continue;
    if (!main.portions.every((p) => p.winners.length === 1 && p.winners[0] === st.seat)) continue;
    const showing = st.shown || st.holeCards.every((c) => st.shownCards.includes(c));
    if (!showing) continue;
    const payments = s.seats.filter((x) => x.seat !== st.seat).map((x) => ({ seat: x.seat, amount: Math.min(amount, x.stack) })).filter((x) => x.amount > 0);
    for (const p of payments) seatOf(s, p.seat)!.stack -= p.amount;
    const total = payments.reduce((a, p) => a + p.amount, 0);
    st.stack += total;
    s.bounty = { winner: st.seat, payments };
    events.push(pub("BOUNTY_PAID", { winner: st.seat, payments, total }));
    return;
  }
}
