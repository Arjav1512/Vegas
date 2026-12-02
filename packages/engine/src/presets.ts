/** Raise presets for the action bar (design.md §4.10): Min, ½ Pot, ¾ Pot, Pot, All-in, clamped to legal bounds. */
import type { LegalActions } from "./types";

export interface RaisePreset {
  readonly label: "Min" | "½ Pot" | "¾ Pot" | "Pot" | "All-in" | "Max";
  readonly amount: number;
}

export function raisePresets(legal: LegalActions): RaisePreset[] {
  if (!legal.raise) return [];
  const { min, max } = legal.raise;
  const toCall = Math.max(0, legal.currentBet - legal.streetContribution);
  const potSized = (fraction: number) => Math.floor(legal.currentBet + fraction * (legal.potTotal + toCall));
  const topLabel: RaisePreset["label"] = max === legal.allInTo ? "All-in" : "Max";
  const raw: RaisePreset[] = [
    { label: "Min", amount: min },
    { label: "½ Pot", amount: potSized(0.5) },
    { label: "¾ Pot", amount: potSized(0.75) },
    { label: "Pot", amount: potSized(1) },
    { label: topLabel, amount: max },
  ];
  const out: RaisePreset[] = [];
  for (const p of raw) {
    const amount = Math.min(max, Math.max(min, p.amount));
    const label: RaisePreset["label"] = amount === max ? topLabel : p.label;
    const existing = out.findIndex((x) => x.amount === amount);
    if (existing === -1) out.push({ label, amount });
    else if (label === topLabel) out[existing] = { label, amount };
  }
  return out.sort((a, b) => a.amount - b.amount);
}
