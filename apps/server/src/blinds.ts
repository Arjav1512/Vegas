/**
 * Rising blind levels (host setting): pure. The ladder and blindsAtLevel live in @vegas/protocol so the client can show
 * the next level's blinds; re-exported here for the server.
 */
export { blindsAtLevel, LEVEL_MULTIPLIERS, type Blinds } from "@vegas/protocol";

/** Level (0-based) after `elapsedMs` of play with levels of `minutes`. */
export function levelAt(elapsedMs: number, minutes: number): number {
  return Math.max(0, Math.floor(elapsedMs / (minutes * 60_000)));
}
