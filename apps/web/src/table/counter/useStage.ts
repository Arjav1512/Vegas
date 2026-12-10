// Stage scaling (docs/design-system/foundations.md §3.2). The table is designed on fixed stages, desktop 1440x900 and
// phone 390x844; the whole stage scales to the window and is centred. Panels (drawers, sheets, dialogs) are not scaled.
import { useEffect, useState } from "react";
import { frameSize, type Frame } from "../../game/seating";
import { LAYOUT } from "../../styles/tokens";

export interface StageFit {
  readonly frame: Frame;
  readonly scale: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Desktop >= 1656: chat and the hand log dock at the right instead of floating. */
  readonly wide: boolean;
  /** Phone only: the header and console layer and the table layer, scaled separately (QA-12). */
  readonly split?: PhoneSplit | undefined;
}

/** A layer drawn on the 390 px wide phone stage: its window position and scale. */
export interface StageLayer {
  readonly scale: number;
  readonly left: number;
  readonly top: number;
}

/**
 * QA-12: on a short phone screen the header and console keep their designed size (every console target stays
 * at least 44 pt) and only the table area (felt, seats, pot, board) shrinks into the space between them.
 */
export interface PhoneSplit {
  /** Header, console, sheets and notices. `height` is in stage pixels; `bottom` is the gap under the console. */
  readonly chrome: StageLayer & { readonly height: number; readonly bottom: number };
  /** Felt, seats, bets, pot, board and the motion over them, drawn from y 56 to just above the console. */
  readonly table: StageLayer;
}

const P = LAYOUT.phone;
/** The table area on the phone stage: from under the header to the bottom of the front edge (56 to 481). */
const TABLE_TOP = P.header.height;
const TABLE_BOTTOM = P.frontEdge.top + P.frontEdge.height;
/** Gap between the front edge and the console (9), and under the console at full size (24). */
const CONSOLE_GAP = P.console.top - TABLE_BOTTOM;
const CONSOLE_BOTTOM = LAYOUT.frame.phone[1] - P.console.top - P.console.height;
/** SPEC-GAP: on a short screen the first 16 px come out of the gap under the console (24 down to 8). */
const CONSOLE_BOTTOM_MIN = 8;
/** Below this the table would be too small to read (a phone held sideways): the whole stage scales as before. */
export const MIN_TABLE_SCALE = 0.4;

/** Pure: the phone split for a window, given the whole-stage fit (scale, left, top) fitStage computed. */
export function phoneSplit(vw: number, vh: number, whole: StageLayer): PhoneSplit {
  const [w, h] = LAYOUT.frame.phone;
  const same = { chrome: { ...whole, height: h, bottom: CONSOLE_BOTTOM }, table: whole };
  if (whole.scale >= 1) return same;
  // The console is 374 wide at x 8: at scale 1 it fits any window at least 374 wide; narrower, it fits the width.
  const scale = Math.min(1, vw / P.console.width);
  const height = vh / scale;
  const bottom = Math.max(CONSOLE_BOTTOM_MIN, CONSOLE_BOTTOM - (h - height));
  const consoleTop = height - bottom - P.console.height;
  const room = (consoleTop - CONSOLE_GAP - TABLE_TOP) * scale;
  const tableScale = Math.min(vw / w, room / (TABLE_BOTTOM - TABLE_TOP));
  if (tableScale < MIN_TABLE_SCALE) return same;
  return {
    chrome: { scale, left: (vw - w * scale) / 2, top: 0, height, bottom },
    table: { scale: tableScale, left: (vw - w * tableScale) / 2, top: TABLE_TOP * scale - TABLE_TOP * tableScale },
  };
}

/** Pure: the frame and scale for a viewport, and whether a docked panel takes the right 360 px. */
export function fitStage(vw: number, vh: number, docked: boolean): StageFit {
  const wide = vw >= 1656;
  const frame: Frame = vw < 1280 ? "phone" : "desktop";
  const { w, h } = frameSize(frame);
  let scale: number;
  let avail = vw;
  if (frame === "phone") {
    // Phone: vw / 390 (tablet: max 1.54). SPEC-GAP: also capped by the height so a short window never crops the console.
    scale = Math.min(vw / w, vh / h, vw >= 768 ? 1.54 : Infinity);
  } else if (wide && docked) {
    avail = vw - 360;
    scale = Math.min(1, avail / w, vh / h);
  } else {
    scale = Math.min(vw / w, vh / h);
  }
  const width = w * scale;
  const height = h * scale;
  const left = Math.max(0, (avail - width) / 2);
  const top = Math.max(0, (vh - height) / 2);
  const split = frame === "phone" ? phoneSplit(vw, vh, { scale, left, top }) : undefined;
  return { frame, scale, width, height, left, top, wide, split };
}

export function useStage(docked: boolean, override?: Frame): StageFit {
  const read = () => {
    const fit = fitStage(window.innerWidth, window.innerHeight, docked);
    if (!override || override === fit.frame) return fit;
    const { w, h } = frameSize(override);
    return { ...fit, frame: override, scale: 1, width: w, height: h, left: 0, top: 0, split: undefined };
  };
  const [fit, setFit] = useState(read);
  useEffect(() => {
    const on = () => setFit(read());
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
    // read depends only on docked and override
  }, [docked, override]);
  return fit;
}
