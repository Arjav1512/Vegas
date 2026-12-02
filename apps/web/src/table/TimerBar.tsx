import { useEffect, useState } from "react";

/** Thin countdown bar with seconds, from the server deadline corrected for clock offset (UI-003). */
export function TimerBar({ deadline, totalSec, serverNow }: { deadline: number; totalSec: number; serverNow: () => number }) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, [serverNow]);
  const leftMs = Math.max(0, deadline - now);
  const fraction = Math.min(1, leftMs / (totalSec * 1000));
  const secs = Math.ceil(leftMs / 1000);
  return (
    <div className={`timer${secs <= 10 ? " timer-warn" : ""}`} role="timer" aria-label={`${secs} seconds left`}>
      <div className="timer-fill" style={{ width: `${fraction * 100}%` }} />
      <span className="timer-text">{secs}s</span>
    </div>
  );
}
