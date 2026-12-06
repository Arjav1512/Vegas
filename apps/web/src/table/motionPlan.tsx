// The animation plan for the snapshot on screen (lib/cuePlan.ts), shared with the board, seats, pot and console so
// each can play its part of the moment through lib/motion.ts. Null outside a live table (dev screens, tests): then
// nothing animates and every part renders its final state.
import { createContext, useContext } from "react";
import type { Plan } from "../lib/cuePlan";

export interface MotionPlan {
  readonly plan: Plan;
  /** Increments with every snapshot, so a part plays each moment once. */
  readonly key: number;
}

export const MotionPlanContext = createContext<MotionPlan | null>(null);

export function useMotionPlan(): MotionPlan | null {
  return useContext(MotionPlanContext);
}
