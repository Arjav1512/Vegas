/**
 * A whole number of seconds as a clock: 0 -> "0:00", 75 -> "1:15".
 *
 * Callers keep their own rounding (ceil for a countdown, floor for
 * elapsed time) and pass the already-rounded seconds in; this only
 * formats, and never shows a negative clock.
 */
export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
