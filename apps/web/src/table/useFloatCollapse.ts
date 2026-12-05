// Float panels (chat, hand log) on desktop 1280-1655 (foundations.md §3.2, float-panel.md): when the acting seat lies
// under the panel (400 x 548 at right 20, top 72 of the 1440 stage), it collapses to the 56 x 168 rail until the action
// moves on; a click on the rail opens it again for that turn. Docked panels (>= 1656) and the phone never collapse.
import type { TableView } from "@vegas/protocol";
import { useState } from "react";
import { anchorSeat, seatSlots, slotCenter, type Frame } from "../game/seating";

const FLOAT = { left: 1020, top: 72, right: 1420, bottom: 620 };

/** Pure: does the acting seat's centre fall inside the float panel's box on the desktop stage? */
export function seatUnderFloat(view: TableView): boolean {
  const turn = view.turn?.seat;
  if (turn === undefined || turn === view.you.seat) return false;
  const slot = seatSlots(view.config.maxSeats, anchorSeat(view)).get(turn);
  if (!slot) return false;
  const c = slotCenter("desktop", slot);
  return c.x >= FLOAT.left && c.x <= FLOAT.right && c.y >= FLOAT.top && c.y <= FLOAT.bottom;
}

export function useFloatCollapse(view: TableView, frame: Frame, docked: boolean): { collapsed: boolean; expand: () => void } {
  const turnKey = view.turn ? `${view.handNumber}:${view.turn.seat}:${view.turn.deadline}` : null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const collapsed = frame === "desktop" && !docked && seatUnderFloat(view) && openedFor !== turnKey;
  return { collapsed, expand: () => setOpenedFor(turnKey) };
}
