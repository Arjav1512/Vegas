/**
 * Chip graphics (design.md §4.5): an amount shown as a short stack of chips by denomination. Decorative only:
 * the number beside it is always the source of truth. Colours follow the common home-game convention, drawn
 * as original SVG in Effects.tsx.
 */
export interface Denomination {
  readonly value: number;
  readonly face: string;
  readonly edge: string;
}

export const DENOMINATIONS: readonly Denomination[] = [
  { value: 1000, face: "#e0b43c", edge: "#5d4210" },
  { value: 500, face: "#7444b0", edge: "#f1e9ff" },
  { value: 100, face: "#25252b", edge: "#ece4d0" },
  { value: 25, face: "#1d8549", edge: "#f4f1e6" },
  { value: 5, face: "#c42f3a", edge: "#fbefe9" },
  { value: 1, face: "#f1ece0", edge: "#2a5fb8" },
];

/** Denominations for the chips to draw, bottom to top, largest first; at most `max` chips. */
export function chipBreakdown(amount: number, max = 5): Denomination[] {
  const out: Denomination[] = [];
  let left = Math.max(0, Math.floor(amount));
  for (const d of DENOMINATIONS) {
    while (left >= d.value && out.length < max) {
      out.push(d);
      left -= d.value;
    }
  }
  if (out.length === 0) out.push(DENOMINATIONS[DENOMINATIONS.length - 1]!);
  return out;
}
