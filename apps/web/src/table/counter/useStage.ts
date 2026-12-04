// Stage scaling (docs/design-system/foundations.md §3.2). The table is designed on fixed stages, desktop 1440x900 and
// phone 390x844; the whole stage scales to the window and is centred. Panels (drawers, sheets, dialogs) are not scaled.
import { useEffect, useState } from "react";
import { frameSize, type Frame } from "../../game/seating";

export interface StageFit {
  readonly frame: Frame;
  readonly scale: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Desktop >= 1656: chat and the hand log dock at the right instead of floating. */
  readonly wide: boolean;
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
  return { frame, scale, width, height, left: Math.max(0, (avail - width) / 2), top: Math.max(0, (vh - height) / 2), wide };
}

export function useStage(docked: boolean, override?: Frame): StageFit {
  const read = () => {
    const fit = fitStage(window.innerWidth, window.innerHeight, docked);
    if (!override || override === fit.frame) return fit;
    const { w, h } = frameSize(override);
    return { ...fit, frame: override, scale: 1, width: w, height: h, left: 0, top: 0 };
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
