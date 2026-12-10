// Stage scaling (docs/design-system/foundations.md §3.2). The table is designed on fixed stages, desktop 1440x900 and
// phone 390x844; the whole stage scales to the window and is centred. Panels (drawers, sheets, dialogs) are not scaled.
import { useEffect, useState } from "react";
import { consoleCenter, frameSize, type Frame } from "../../game/seating";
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
 * QA-12 (owner, 2026-12-10): on a short phone screen every console target stays at least 44 x 44 pt. As the window
 * gets shorter: first the gap under the console shrinks (24 to 8), then the console compresses its spacing and info
 * area (the hero cards get smaller; no target shrinks), and only then does the table area shrink. On a narrow phone
 * the console reflows to the window width instead of scaling down.
 */
export interface PhoneSplit {
  /** Header, console, sheets and notices, never scaled below 1. `width` and `height` are in its own pixels. */
  readonly chrome: StageLayer & {
    readonly width: number;
    readonly height: number;
    /** The gap under the console. */
    readonly bottom: number;
    /** The console's width (374 at full size, narrower on a narrow phone). */
    readonly consoleWidth: number;
    /** How many pixels the console gave up (0 to CONSOLE_SQUEEZE_MAX); its height is 330 minus this. */
    readonly squeeze: number;
  };
  /** Felt, seats, bets, pot, board and the motion over them, fitted between the header and the console. */
  readonly table: StageLayer;
  /** Where your own cards are, in table-layer stage pixels: animations to and from you fly there. */
  readonly hero: { readonly x: number; readonly y: number };
  /** The action banner's top in table-layer stage pixels: just under the header. */
  readonly bannerTop: number;
}

const P = LAYOUT.phone;
const [STAGE_W, STAGE_H] = LAYOUT.frame.phone;
const HEADER = P.header.height;
/** The part of the table that must show when it shrinks: from just above the rail (80) to the front edge (481). */
const TABLE_TOP = P.rail.top - 4;
const TABLE_BOTTOM = P.frontEdge.top + P.frontEdge.height;
/** Gap between the front edge and the console (9), and under the console at full size (24). */
const CONSOLE_GAP = P.console.top - TABLE_BOTTOM;
const CONSOLE_BOTTOM = STAGE_H - P.console.top - P.console.height;
/** SPEC-GAP: on a short screen the first 16 px come out of the gap under the console (24 down to 8). */
const CONSOLE_BOTTOM_MIN = 8;
/** What the console can give up without shrinking a target: its hero cards and spacing (the turn console is the tightest). */
export const CONSOLE_SQUEEZE_MAX = 30;
/** The console never scales below this: its smallest targets (presets, −/+, time bank) are 44 pt at full size. */
const CONSOLE_MIN_SCALE = 44 / 44;
/** On a phone narrower than the stage the console keeps at least this margin each side. */
const NARROW_MARGIN = 4;
/** Below this the table would be too small to read (a phone held sideways): the whole stage scales as before. */
export const MIN_TABLE_SCALE = 0.4;

/** Your cards' centre in the console at a given squeeze: cards at 12,13, two of them 136 x 88 at full size. */
export function heroCardsCentre(squeeze: number): { x: number; y: number } {
  const zoom = handZoom(squeeze);
  return { x: 12 + 68 * zoom, y: 13 + 44 * zoom };
}

/** The hero cards' size factor at a squeeze: the 88 px cards give up the squeeze (0.66 at 30). */
export function handZoom(squeeze: number): number {
  return (88 - squeeze) / 88;
}

/** Pure: the phone split for a window, given the whole-stage fit (scale, left, top) fitStage computed. */
export function phoneSplit(vw: number, vh: number, whole: StageLayer): PhoneSplit {
  const same: PhoneSplit = {
    chrome: { ...whole, width: STAGE_W, height: STAGE_H, bottom: CONSOLE_BOTTOM, consoleWidth: P.console.width, squeeze: 0 },
    table: whole,
    hero: consoleCenter("phone"),
    bannerTop: HEADER + 6,
  };
  if (whole.scale >= 1) return same;
  const scale = CONSOLE_MIN_SCALE;
  const width = Math.min(STAGE_W, vw / scale);
  const consoleWidth = Math.min(P.console.width, width - 2 * NARROW_MARGIN);
  // A tall narrow phone keeps the designed height, centred.
  const height = Math.min(STAGE_H, vh / scale);
  const top = (vh - height * scale) / 2;
  const short = STAGE_H - height;
  const bottom = Math.max(CONSOLE_BOTTOM_MIN, CONSOLE_BOTTOM - short);
  const squeeze = Math.min(CONSOLE_SQUEEZE_MAX, Math.max(0, short - (CONSOLE_BOTTOM - CONSOLE_BOTTOM_MIN)));
  const consoleTop = height - bottom - (P.console.height - squeeze);
  const room = (consoleTop - CONSOLE_GAP - HEADER) * scale;
  const tableH = TABLE_BOTTOM - TABLE_TOP;
  const tableScale = Math.min(1, vw / STAGE_W, room / tableH);
  if (tableScale < MIN_TABLE_SCALE) return same;
  const tableTop = top + HEADER * scale + Math.max(0, (room - tableH * tableScale) / 2) - TABLE_TOP * tableScale;
  const tableLeft = (vw - STAGE_W * tableScale) / 2;
  const left = (vw - width * scale) / 2;
  const consoleLeft = (width - consoleWidth) / 2;
  const cards = heroCardsCentre(squeeze);
  const toTable = (x: number, y: number) => ({ x: (x - tableLeft) / tableScale, y: (y - tableTop) / tableScale });
  return {
    chrome: { scale, left, top, width, height, bottom, consoleWidth, squeeze },
    table: { scale: tableScale, left: tableLeft, top: tableTop },
    hero: toTable(left + (consoleLeft + cards.x) * scale, top + (consoleTop + cards.y) * scale),
    bannerTop: toTable(0, top + (HEADER + 6) * scale).y,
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
