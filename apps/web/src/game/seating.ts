// Where each seat sits on the Counter stage (docs/design-system/foundations.md §3.3-3.4). Pure: no React, no DOM.
//
// The viewer's seat is always the console at the bottom ("Seat 1 is always you"); the other seats continue clockwise
// (increasing seat number) through the design's slots 2-9: left-bottom, left, left-upper, top-left, top-right,
// right-upper, right, right-bottom. A watcher is anchored on the first open seat, so the console can offer it.
import type { TableView } from "@vegas/protocol";
import { LAYOUT } from "../styles/tokens";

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
 * Bet pill centre for a slot. S6b shows the top seats' bet 120 px (desktop) / 55 px (phone) below the seat centre.
 * SPEC-GAP: the other slots are not drawn with bets; side seats bet inward on the felt at the same distance.
 */
export function betCenter(frame: Frame, slot: SlotKey): StagePoint {
  const c = slotCenter(frame, slot);
  const down = frame === "desktop" ? 120 : 55;
  const side = frame === "desktop" ? 128 : 0;
  switch (slot) {
    case 2:
      return frame === "desktop" ? { x: c.x + side, y: c.y - 20 } : { x: c.x + 62, y: c.y + 10 };
    case 3:
      return frame === "desktop" ? { x: c.x + side, y: c.y + 20 } : { x: c.x + 62, y: c.y + 10 };
    case 8:
      return frame === "desktop" ? { x: c.x - side, y: c.y + 20 } : { x: c.x - 62, y: c.y + 10 };
    case 9:
      return frame === "desktop" ? { x: c.x - side, y: c.y - 20 } : { x: c.x - 62, y: c.y + 10 };
    default:
      return { x: c.x, y: c.y + down };
  }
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
