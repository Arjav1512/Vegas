// Plays each snapshot's moment on the table stage (lib/motion.ts, ADR 0004): the parts of the plan that belong to the
// board, the seats and the pot. Runs before paint (layout effect), so a card about to deal in never flashes at its
// final place first. A newer snapshot finishes the previous moment at once. Without a plan (dev screens, tests)
// nothing animates.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { MOTION } from "../../styles/tokens";
import { appearAt, crossFadeIn, dealAndFlip, finish, flipUp, foldAway, glideFrom, land, riseIn, settle } from "../../lib/motion";
import { useMotionPlan } from "../motionPlan";

type Anim = Parameters<typeof finish>[0][number];

export function useTableMotion(stage: RefObject<HTMLElement | null>, heroSeat: number | null): void {
  const mp = useMotionPlan();
  const badge = useRef({ hand: -1, text: "" });
  const waiting = useRef(false);
  const dealer = useRef<{ hand: number; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const root = stage.current;
    if (!mp || !root) return;
    const { plan } = mp;
    const anims: Anim[] = [];
    const hand = Number(root.closest("[data-hand]")?.getAttribute("data-hand") ?? -1);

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

    // #2 Hole cards: as the deal reaches each seat, an opponent's backs appear and your own cards rise in.
    for (const [seatKey, delay] of Object.entries(plan.seatCardDelays)) {
      const seat = Number(seatKey);
      if (plan.revealed.includes(seat)) continue;
      if (seat === heroSeat) {
        const cards = [...root.querySelectorAll<HTMLElement>('[data-testid="hero-cards"] .c-hand__cards > .c-card')];
        if (cards.length > 0) anims.push(riseIn(cards, delay));
      } else {
        const backs = root.querySelector<HTMLElement>(`[data-testid="seat-${seat}"] .c-backs`);
        if (backs) anims.push(appearAt(backs, delay));
      }
    }

    // #5 Showdown: shown hands turn face up at their moment; then, once the result is named, the winning cards lift
    // and the unused ones darken together (their CSS transitions, m 200 standard, held until that moment).
    for (const seat of plan.revealed) {
      for (const card of root.querySelectorAll<HTMLElement>(`[data-testid="seat-${seat}"] .c-card`)) anims.push(flipUp(card, card.querySelector(".c-card__cover"), plan.seatCardDelays[seat] ?? 0));
    }
    if (plan.winnerAt > 0) {
      const marked = [...root.querySelectorAll<HTMLElement>(".c-card.is-lifted, .c-card.is-unused")];
      for (const card of marked) card.style.transitionDelay = `${plan.winnerAt}ms`;
      anims.push(gsap.delayedCall((plan.winnerAt + 2 * MOTION.duration.m) / 1000, () => marked.forEach((card) => (card.style.transitionDelay = ""))));
    }

    // #7 You folded: your cards slide down and fade, then settle back in their dimmed folded state. (An opponent's
    // card backs fly to the centre as a flight.)
    if (heroSeat !== null && plan.folds.includes(heroSeat)) {
      const cards = [...root.querySelectorAll<HTMLElement>('[data-testid="hero-cards"] .c-hand__cards > .c-card')];
      if (cards.length > 0) anims.push(foldAway(cards));
    }

    // #6 Your hand changed (a new ranking, e.g. pair to two pair on the turn): the badge settles in with its text.
    const badges = [...root.querySelectorAll<HTMLElement>('[data-testid="hero-cards"] .c-hand__badge')];
    const text = badges.map((b) => b.textContent).join("|");
    if (text && hand === badge.current.hand && text !== badge.current.text) for (const b of badges) anims.push(settle(b));
    badge.current = { hand, text };

    // #9 A new hand: the dealer button glides from the last dealer's seat to the new one. Measured in stage pixels
    // (the stage is scaled to the window). Your own seat has no button on the table, so to or from you it appears.
    const button = root.querySelector<HTMLElement>(".c-dealer");
    // The table layer (on the phone the console and header are a separate layer, QA-12).
    const tableLayer = root.querySelector<HTMLElement>(".t-stage") ?? root;
    const stageBox = tableLayer.getBoundingClientRect();
    const scale = stageBox.width / (tableLayer.offsetWidth || 1);
    const box = button?.getBoundingClientRect();
    const at = button && box ? { hand, x: (box.left - stageBox.left) / scale, y: (box.top - stageBox.top) / scale } : null;
    const was = dealer.current;
    if (button && at && was && was.hand !== hand && (at.x !== was.x || at.y !== was.y)) anims.push(glideFrom(button, was.x - at.x, was.y - at.y));
    dealer.current = at;

    // #8 Your turn: Fold / Call / Raise fade in exactly where the pre-actions were (nothing moves).
    const actions = root.querySelector<HTMLElement>(".c-console .c-actions");
    if (actions && waiting.current) anims.push(crossFadeIn(actions));
    waiting.current = root.querySelector(".c-console .c-pre__group") !== null;

    // #10 A bet settles on the felt as its chips land.
    for (const l of plan.lands) {
      const pill = root.querySelector<HTMLElement>(`[data-bet-seat="${l.seat}"] .c-bet`);
      if (pill) anims.push(land(pill, l.at, l.strong));
    }

    // #4 Each winner's +amount pill appears as the award chips land (the stack counts up meanwhile).
    for (const award of plan.awards) {
      const pill =
        award.seat === heroSeat
          ? root.querySelector<HTMLElement>('[data-testid="hero-cards"] .c-hand__pill')
          : root.querySelector<HTMLElement>(`[data-testid="seat-${award.seat}"] .c-seat__under, [data-testid="seat-${award.seat}"] .c-plate__under`);
      if (pill) anims.push(appearAt(pill, award.at + award.duration));
    }

    return () => finish(anims);
  }, [mp, stage, heroSeat]);
}
