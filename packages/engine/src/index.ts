/**
 * @vegas/engine public entry point (docs/game-rules.md §1).
 *
 * Only what is exported here is reachable by other packages (package.json "exports").
 * Test-only helpers live in ../test-support and are deliberately NOT exported (ADR 0003).
 */
export { RANKS, SUITS, canonicalDeck, isCard, rankValue, type Card, type Rank, type Suit } from "./cards";
export { shuffle, uniformInt, type Rng } from "./rng";
export { ENABLED_VARIANTS, STREET_ORDER, VARIANTS, type BettingStructure, type BoardStreet, type HandUse, type Street, type VariantId, type VariantSpec } from "./variants";
export { cardsNeeded, dealLayout, deckFits, type DealLayout } from "./deal";
export { bestFive, bestHandValue, describeHand, evaluateHand, handCategory, madeHandName, type HandValue } from "./evaluator";
export { buildPots, splitAmount, type Pot, type PotContribution } from "./pots";
export { ENGINE_VERSION, apply, isSettled, legalActions, newHand, nextButton, pendingInputs, rabbitCards } from "./hand";
export { BAD_BEAT_QUALIFIERS, badBeatShares, highHandCandidate, proRata, qualifiesBadBeat, type BadBeatQualifier, type BadBeatRules, type HighHand } from "./jackpot";
export { viewFor, type HandView, type PotView, type ResultView, type SeatView } from "./view";
export { raisePresets, type RaisePreset } from "./presets";
export type * from "./types";
export { shortHandText } from "./handText";
