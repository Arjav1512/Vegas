/** Raise amount helpers for the action bar. The server re-validates everything; these only keep input sensible. */
export function clampAmount(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function stepAmount(value: number, delta: number, min: number, max: number): number {
  return clampAmount(value + delta, min, max);
}

export function formatChips(n: number): string {
  return n.toLocaleString("en-US");
}
