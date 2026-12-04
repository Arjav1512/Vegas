/**
 * Geometry helpers for the animation planner (lib/cuePlan.ts), in % of the stage. Seat placement itself is in
 * game/seating.ts (docs/design-system/foundations.md §3.3-3.4).
 */
export type Orientation = "landscape" | "portrait";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where a seat's bet sits: in front of the player toward the pot, clear of their cards and name plate. */
export function betPoint(seatPos: Point, isHero: boolean, orientation: Orientation = "landscape"): Point {
  const f = isHero ? (orientation === "portrait" ? 0.62 : 0.66) : orientation === "portrait" ? 0.47 : 0.38;
  return towardCenter(seatPos, f);
}

/**
 * Dealer button: a little way toward the centre and offset to the side, so it never sits under the name plate
 * or on top of the bet (which lies on the straight line to the centre).
 */
export function dealerPoint(seatPos: Point, orientation: Orientation = "landscape", isHero = false): Point {
  const aspect = orientation === "portrait" ? 1.55 : 0.5; // table height / width
  const dx = 50 - seatPos.x;
  const dy = (50 - seatPos.y) * aspect;
  const len = Math.hypot(dx, dy) || 1;
  // Far enough in to clear an opponent's plate; the hero's large hole cards need a wider sideways step.
  const along = isHero ? 0.3 : 0.4;
  const side = isHero ? 17 : 9; // % of table width
  // Work in screen proportions (y scaled by the aspect ratio) so "sideways" is a true right angle.
  const seatY = (seatPos.y - 50) * aspect;
  const x = seatPos.x + dx * along + (-dy / len) * side;
  const y = seatY + dy * along + (dx / len) * side;
  return { x, y: 50 + y / aspect };
}

/** A point part of the way from a seat toward the table centre. */
export function towardCenter(p: Point, fraction: number): Point {
  return { x: p.x + (50 - p.x) * fraction, y: p.y + (50 - p.y) * fraction };
}
