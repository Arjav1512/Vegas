import { useEffect, useRef, useState } from "react";
import { play } from "../lib/sound";

/** Countdown bar with seconds from the server deadline (UI-003). Ticks in the last 5 s on your own turn. */
export function TimerBar({ deadline, totalSec, serverNow, isHero, bank = false }: { deadline: number; totalSec: number; serverNow: () => number; isHero: boolean; bank?: boolean }) {
  const [now, setNow] = useState(serverNow());
  // The bank's total is what was left when it started: remember the first value so the bar drains smoothly.
  const total = useRef(totalSec);
  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 200);
    return () => clearInterval(id);
  }, [serverNow]);
  const leftMs = Math.max(0, deadline - now);
  const fraction = Math.min(1, leftMs / (total.current * 1000));
  const secs = Math.ceil(leftMs / 1000);
  useEffect(() => {
    if (isHero && secs > 0 && secs <= 5 && lastTick.current !== secs) {
      lastTick.current = secs;
      play("timerLow");
    }
  }, [secs, isHero]);
  return (
    <div className={`timer${secs <= 10 ? " timer-warn" : ""}${bank ? " timer-bank" : ""}`} role="timer" aria-label={`${bank ? "Time bank: " : ""}${secs} seconds left`}>
      <div className="timer-fill" style={{ width: `${fraction * 100}%` }} />
      <span className="timer-text">{secs}s</span>
    </div>
  );
}
