// Where each seat sits on the Counter stage (docs/design-system/foundations.md §3.3-3.4). Pure: no React, no DOM.
//
// The viewer's seat is always the console at the bottom ("Seat 1 is always you"); the other seats continue clockwise
// (increasing seat number) through the design's slots 2-9: left-bottom, left, left-upper, top-left, top-right,
// right-upper, right, right-bottom. A watcher is anchored on the first open seat, so the console can offer it.
import type { TableView } from "@vegas/protocol";
import { LAYOUT, TOKENS } from "../styles/tokens";

export type Frame = "desktop" | "phone";
export type SlotKey = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | "T";

export interface StagePoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Slots used by table size, so seats never jump when players come and go. The design draws only the full 9-seat
 * table. SPEC-GAP: smaller tables use a subset of the 9-seat slots; heads-up and 4/6/8 seats also use "T", the
 * midpoint of the two top slots.
 */
export const SLOT_SETS: Readonly<Record<number, readonly SlotKey[]>> = {
  2: ["T"],
  3: [4, 7],
  4: [3, "T", 8],
  5: [3, 5, 6, 8],
  6: [3, 4, "T", 7, 8],
  7: [3, 4, 5, 6, 7, 8],
  8: [2, 3, 4, "T", 7, 8, 9],
  9: [2, 3, 4, 5, 6, 7, 8, 9],
};

function centers(frame: Frame): Record<SlotKey, StagePoint> {
  const src = frame === "desktop" ? LAYOUT.desktop.seatCenters : LAYOUT.phone.plateCenters;
  const out = {} as Record<SlotKey, StagePoint>;
  for (const k of [2, 3, 4, 5, 6, 7, 8, 9] as const) {
    const [x, y] = src[String(k) as keyof typeof src] as readonly [number, number];
    out[k] = { x, y };
  }
  out.T = { x: (out[5].x + out[6].x) / 2, y: out[5].y };
  return out;
}

const CENTERS: Record<Frame, Record<SlotKey, StagePoint>> = { desktop: centers("desktop"), phone: centers("phone") };

/** Seat (avatar or plate) centre for a slot, in stage px. */
export function slotCenter(frame: Frame, slot: SlotKey): StagePoint {
  return CENTERS[frame][slot];
}

/**
 * Cards shown at a seat (owner, 2026-12-17: readable across the table, never covered). Desktop: one row standing on
 * the avatar's bottom edge, growing upward. Phone: the plate grows to 92 x 86 with the cards across its top; four
 * cards stand two by two, so an Omaha hand reads at the size of a Hold'em one.
 */
export const SHOWN = {
  desktop: { gap: 4, /** The top seats drop this much, so their taller cards stay under the header. */ topDrop: 20 },
  phone: { width: 92, height: 86, /** Plate centres by row: three grown plates fit between the header and the board. */ rows: [123, 212, 301] },
} as const;

/** The desktop row's width for a number of shown cards. */
export function shownWidth(cards: number): number {
  const [w] = TOKENS.size.card[cards > 3 ? "seat-show-4-desktop" : "seat-show-desktop"];
  return cards * w + (cards - 1) * SHOWN.desktop.gap;
}

const isTop = (slot: SlotKey) => slot === 5 || slot === 6 || slot === "T";
const isLeft = (slot: SlotKey) => slot === 2 || slot === 3 || slot === 4;
const isRight = (slot: SlotKey) => slot === 7 || slot === 8 || slot === 9;
/** Space kept between a side seat's cards and the edge of the stage. */
const EDGE = 8;

/** Where a seat showing `cards` cards is drawn: its centre, and how far the card row moves in from the stage edge. */
export function shownSeat(frame: Frame, slot: SlotKey, cards: number): StagePoint & { readonly shift: number } {
  const c = slotCenter(frame, slot);
  if (frame === "phone") {
    const row = slot === 2 || slot === 9 ? 2 : slot === 3 || slot === 8 ? 1 : 0;
    return { x: c.x, y: SHOWN.phone.rows[row]!, shift: 0 };
  }
  const half = shownWidth(cards) / 2;
  const shift = Math.max(0, EDGE - (c.x - half)) - Math.max(0, c.x + half - (LAYOUT.frame.desktop[0] - EDGE));
  return { x: c.x, y: c.y + (isTop(slot) ? SHOWN.desktop.topDrop : 0), shift };
}

export interface BetSpot extends StagePoint {
  /**
   * Which point of the pill sits there: side seats hold its outer edge, so a long amount grows toward the pot.
   * "plate": the pill is drawn inside the seat's own plate (a phone corner seat showing its cards).
   */
  readonly anchor: "center" | "left" | "right" | "plate";
}

/** Phone: the outer edge of the side seats' bets, clear of a grown plate (4 to 96 and 294 to 386). */
const PHONE_BET_EDGE = 100;

/**
 * Where a seat's bet pill goes (`shown` = how many cards it shows; `backs` = it has card backs beside its avatar). Every bet lies clearly nearest its own seat, so
 * nobody can mistake whose it is (owner, 2026-12-17; measured in e2e/card-layout.spec.ts), and on nothing else:
 * - the top seats' bets are under them (S6b);
 * - desktop side seats' bets stand beside their avatar, or past the cards they show;
 * - phone side seats' bets stand beside their plate;
 * - the phone's corner seats have no felt of their own (the next seats are closer to all of it), so their bet hangs
 *   from their own plate, whose timer and label move to its top edge (hangsBet).
 */
export function betSpot(frame: Frame, slot: SlotKey, shown = 0, backs = true): BetSpot {
  const c = slotCenter(frame, slot);
  if (frame === "phone") {
    if (isTop(slot)) return { x: c.x, y: c.y + (shown ? 53 : 58), anchor: "center" };
    if (hangsBet(frame, slot)) return { x: c.x, y: c.y + 42, anchor: shown ? "plate" : "center" };
    return isLeft(slot) ? { x: PHONE_BET_EDGE, y: c.y + 10, anchor: "left" } : { x: LAYOUT.frame.phone[0] - PHONE_BET_EDGE, y: c.y + 10, anchor: "right" };
  }
  if (isTop(slot)) return { x: c.x, y: c.y + 120 + (shown ? SHOWN.desktop.topDrop : 0), anchor: "center" };
  if (slot === 4 || slot === 7) return { x: c.x, y: c.y + 115, anchor: "center" };
  const anchor = isRight(slot) ? "right" : "left";
  // Past the card backs on the left half (a folded seat has none); past the dealer button on the right half.
  if (shown === 0) return { x: c.x + (isRight(slot) ? -46 : backs ? 57 : 42), y: c.y + (slot === 3 || slot === 8 ? 16 : 10), anchor };
  const s = shownSeat(frame, slot, shown);
  return { x: s.x + s.shift + (isRight(slot) ? -1 : 1) * (shownWidth(shown) / 2 + 10), y: c.y + (slot === 2 || slot === 9 ? -20 : 20), anchor };
}

/**
 * Where your own bet goes: on the felt in front of your console, in the middle, where nobody else's bet can be (pilot
 * feedback, 2026-12-20). With two rows of cards (`rows`) the phone's felt is full to its front edge, so the bet hangs on
 * that edge, like a corner seat's on its plate.
 */
export function ownBetSpot(frame: Frame, rows: number): BetSpot & { readonly hangs: boolean } {
  if (frame === "desktop") return { x: LAYOUT.desktop.pot.centerX, y: 574, anchor: "center", hangs: false };
  return rows > 1 ? { x: LAYOUT.phone.pot.centerX, y: 481, anchor: "center", hangs: true } : { x: LAYOUT.phone.pot.centerX, y: 457, anchor: "center", hangs: false };
}

/**
 * Phone: the plate's timer and label sit on its top edge at the sides (a corner seat's bet hangs from the bottom edge, and
 * the lowest seats stand right above the board); on the bottom edge at the top seats, whose top is under the header.
 */
export function pillOnTop(frame: Frame, slot: SlotKey): boolean {
  return frame === "phone" && !isTop(slot);
}

/** The phone's corner seats: their bet hangs from their own plate. */
export function hangsBet(frame: Frame, slot: SlotKey): boolean {
  return frame === "phone" && (slot === 4 || slot === 7);
}

/** The seat the console stands for: your seat, else the first open seat (or seat 1 when the table is full). */
export function anchorSeat(view: Pick<TableView, "you" | "seats">): number {
  if (view.you.seat !== null) return view.you.seat;
  if (view.you.request) return view.you.request.seat;
  return view.seats.find((s) => s.player === null)?.seat ?? 1;
}

/** Slot of every seat other than the anchor, clockwise from it. */
export function seatSlots(maxSeats: number, anchor: number): Map<number, SlotKey> {
  const set = SLOT_SETS[maxSeats];
  if (!set) throw new RangeError(`unsupported table size ${maxSeats}`);
  const out = new Map<number, SlotKey>();
  for (let i = 1; i < maxSeats; i++) {
    const seat = ((anchor - 1 + i) % maxSeats) + 1;
    out.set(seat, set[i - 1]!);
  }
  return out;
}

/** Where your own cards sit in the console, for animations that fly to or from you. */
export function consoleCenter(frame: Frame): StagePoint {
  return frame === "desktop" ? { x: 258, y: 728 } : { x: 88, y: 548 };
}

/**
 * Where chips bet by a seat land, and where words about a seat showing its cards float ("+50 back"), in % of the
 * stage: the bet pill's own place, and the felt beside the cards.
 */
export function betPositions(frame: Frame, maxSeats: number, anchor: number, shown: ReadonlyMap<number, number>, rows = 1): { bets: Map<number, StagePoint>; labels: Map<number, StagePoint> } {
  const { w, h } = frameSize(frame);
  const pct = (x: number, y: number) => ({ x: (x / w) * 100, y: (y / h) * 100 });
  const phone = frame === "phone";
  const bets = new Map<number, StagePoint>();
  const labels = new Map<number, StagePoint>();
  const own = ownBetSpot(frame, rows);
  bets.set(anchor, pct(own.x, own.y));
  for (const [seat, slot] of seatSlots(maxSeats, anchor)) {
    const cards = shown.get(seat) ?? 0;
    const b = betSpot(frame, slot, cards);
    const inward = (d: number) => b.x + (b.anchor === "left" ? d : b.anchor === "right" ? -d : 0);
    // The chip is the first thing in the pill; a pill is about 60 wide.
    bets.set(seat, pct(inward(phone ? 25 : 30), b.y));
    if (!cards) continue;
    // Half a long label ("+12500 back") in from the edge; a label rises by its own height and a half. A corner seat's
    // label floats on the felt under the top row.
    const corner = hangsBet(frame, slot);
    labels.set(seat, corner ? pct(slot === 4 ? 148 : 242, 230) : pct(inward(phone ? 48 : 64), b.y + (phone ? 28 : 36)));
  }
  return { bets, labels };
}

/** Stage size for a frame. */
export function frameSize(frame: Frame): { readonly w: number; readonly h: number } {
  const [w, h] = frame === "desktop" ? LAYOUT.frame.desktop : LAYOUT.frame.phone;
  return { w, h };
}

/** Seat and bet positions as % of the stage, for the animation planner (lib/cuePlan.ts works in %). */
export function stagePercentPositions(frame: Frame, maxSeats: number, anchor: number, hero?: StagePoint): Map<number, StagePoint> {
  const { w, h } = frameSize(frame);
  const out = new Map<number, StagePoint>();
  for (const [seat, slot] of seatSlots(maxSeats, anchor)) {
    const c = slotCenter(frame, slot);
    out.set(seat, { x: (c.x / w) * 100, y: (c.y / h) * 100 });
  }
  // QA-12: on a short phone the console is drawn apart from the table; the caller passes where your cards really are.
  const me = hero ?? consoleCenter(frame);
  out.set(anchor, { x: (me.x / w) * 100, y: (me.y / h) * 100 });
  return out;
}

/**
 * Where the desktop seat-request popover (340x384) sits for a seat: S2 shows it right of the seat box at the seat's
 * top, its arrow pointing at the avatar. SPEC-GAP: seats on the right half open it to the left (arrow on its right
 * edge); it is kept above the console; the console's own seat opens it above the console's right column.
 */
export function requestPopover(slot: SlotKey | null): { left: number; top: number; arrow: { side: "left" | "right"; top: number } | undefined } {
  const W = 340;
  const H = 384;
  if (slot === null) return { left: 957, top: 628 - H - 12, arrow: undefined };
  const c = slotCenter("desktop", slot);
  const right = c.x > 720;
  const top = Math.max(72, Math.min(c.y - 63, 628 - 12 - H));
  const left = right ? c.x - 64 - 1 - W : c.x + 64 + 1;
  return { left, top, arrow: { side: right ? "right" : "left", top: c.y - top - 7 } };
}
