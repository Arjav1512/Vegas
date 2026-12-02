/** Seat slots from design.md §3.3: positions (x %, y %) on the table box, clockwise from the hero at slot 0. */
export type Orientation = "landscape" | "portrait";
type SlotKey = 0 | 1 | 2 | 3 | 4 | "T" | 5 | 6 | 7 | 8;

const SLOTS: Record<Orientation, Record<SlotKey, readonly [number, number]>> = {
  landscape: { 0: [50, 96], 1: [18, 88], 2: [3, 55], 3: [12, 18], 4: [36, 4], T: [50, 3], 5: [64, 4], 6: [88, 18], 7: [97, 55], 8: [82, 88] },
  portrait: { 0: [50, 97], 1: [8, 80], 2: [4, 58], 3: [6, 34], 4: [22, 8], T: [50, 3], 5: [78, 8], 6: [94, 34], 7: [96, 58], 8: [92, 80] },
};

/** Slots used by table size, keyed by maxSeats so seats never jump (design.md §3.3). */
const SLOT_SETS: Record<number, readonly SlotKey[]> = {
  2: [0, "T"],
  3: [0, 3, 6],
  4: [0, 2, "T", 7],
  5: [0, 2, 4, 5, 7],
  6: [0, 2, 3, "T", 6, 7],
  7: [0, 2, 3, 4, 5, 6, 7],
  8: [0, 1, 2, 3, "T", 6, 7, 8],
  9: [0, 1, 2, 3, 4, 5, 6, 7, 8],
};

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Landscape when the viewport is at least 10% wider than tall (design.md §3, RQ-40). */
export function orientationFor(width: number, height: number): Orientation {
  return width >= height * 1.1 ? "landscape" : "portrait";
}

/**
 * Screen position of every seat. The viewer's seat sits at slot 0 (bottom centre); a viewer without a seat
 * sees seat 1 there. Seats continue clockwise (increasing seat number) around the slot set.
 */
export function seatPositions(maxSeats: number, heroSeat: number | null, orientation: Orientation): Map<number, Point> {
  const set = SLOT_SETS[maxSeats];
  if (!set) throw new RangeError(`unsupported table size ${maxSeats}`);
  const anchor = heroSeat ?? 1;
  const out = new Map<number, Point>();
  for (let i = 0; i < maxSeats; i++) {
    const seat = ((anchor - 1 + i) % maxSeats) + 1;
    const [x, y] = SLOTS[orientation][set[i]!];
    out.set(seat, { x, y });
  }
  return out;
}

/** A point part of the way from a seat toward the table centre (bets ≈ 0.3, dealer button ≈ 0.2). */
export function towardCenter(p: Point, fraction: number): Point {
  return { x: p.x + (50 - p.x) * fraction, y: p.y + (50 - p.y) * fraction };
}
