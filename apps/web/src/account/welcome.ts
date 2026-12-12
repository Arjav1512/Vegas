// P5 (owner's decision 4, 2026-12-12): after a new account is created the dialog closes where the person was and a
// short E3 toast says "Account created. Welcome to Vegas." At a table the table's toast stack shows it; on entry
// pages the entry header does (frames 23, 24).
import { useSyncExternalStore } from "react";

export const WELCOME = "Account created. Welcome to Vegas.";

let current: { readonly id: number; readonly text: string } | null = null;
let next = 1;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export function announce(text: string): void {
  current = { id: next++, text };
  emit();
}

/** Whoever shows the announcement clears it, so it shows once. */
export function clearAnnouncement(id: number): void {
  if (current?.id !== id) return;
  current = null;
  emit();
}

export function useAnnouncement(): { readonly id: number; readonly text: string } | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
