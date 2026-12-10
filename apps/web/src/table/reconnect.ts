/**
 * When to reconnect (QA-04, QA audit 2026-12-09). A drop that fires neither `online` nor a visibility change (a flaky
 * network, the server briefly unreachable) used to wait out a back-off of up to 30 s: the audit measured 16 s from the
 * network coming back to the table being in sync. A friends' table has at most a few dozen sockets, so retrying every
 * few seconds costs nothing.
 */

/** Delay before reconnect attempt `attempt` (0, 1, 2, …): 1 s, 2 s, then every 3 s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(3000, 1000 * 2 ** Math.max(0, attempt));
}

/** How often the client pings; the server answers each PING with a PONG. */
export const PING_EVERY_MS = 15_000;

/**
 * A socket that has heard nothing (not even a PONG) for this long is treated as dead and replaced: a network can drop
 * without the browser noticing for minutes.
 */
export const SILENT_LIMIT_MS = 2 * PING_EVERY_MS + 5000;

/** How often the client checks for silence. */
export const WATCHDOG_EVERY_MS = 5000;

export function isSilent(lastHeardAt: number, now: number): boolean {
  return now - lastHeardAt > SILENT_LIMIT_MS;
}
