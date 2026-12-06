// Plays each snapshot's moment on the table stage (lib/motion.ts, ADR 0004): the parts of the plan that belong to the
// board, the seats and the pot. Runs before paint (layout effect), so a card about to deal in never flashes at its
// final place first. A newer snapshot finishes the previous moment at once. Without a plan (dev screens, tests)
// nothing animates.
import { useLayoutEffect, type RefObject } from "react";
import { dealAndFlip, finish } from "../../lib/motion";
import { useMotionPlan } from "../motionPlan";

type Anim = Parameters<typeof finish>[0][number];

export function useTableMotion(stage: RefObject<HTMLElement | null>): void {
  const mp = useMotionPlan();
  useLayoutEffect(() => {
    const root = stage.current;
    if (!mp || !root) return;
    const { plan } = mp;
    const anims: Anim[] = [];

    // #1 Board: each new card drops into its slot and turns face up (run 2's cards are keyed "r2:<card>").
    const board = root.querySelector<HTMLElement>('[data-testid="board"]');
    if (board) {
      for (const [key, delay] of Object.entries(plan.boardDelays)) {
        const second = key.startsWith("r2:");
        const all = board.querySelectorAll<HTMLElement>(`.c-card[data-card="${second ? key.slice(3) : key}"]`);
        const card = second ? all[all.length - 1] : all[0];
        if (card) anims.push(dealAndFlip(card, card.querySelector(".c-card__cover"), delay));
      }
    }

    return () => finish(anims);
  }, [mp, stage]);
}
