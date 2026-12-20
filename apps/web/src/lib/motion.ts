/**
 * Table motion: the only module that imports GSAP (ADR 0004, TD-021). Durations, easings and staggers come from the
 * motion tokens; the four token curves are registered once with CustomEase, so no GSAP named ease is ever used.
 *
 * Every helper is fire-and-forget: it animates presentation only and never delays input, state or the server's
 * timers. With animation speed Off or `prefers-reduced-motion: reduce`, each helper runs its reduced variant from the
 * foundations §6 motion table (usually a short fade) or snaps to the end state.
 */
import { gsap } from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { MOTION } from "../styles/tokens";
import { getPrefs, speedFactor } from "./prefs";

gsap.registerPlugin(CustomEase);

export type EaseToken = "standard" | "enter" | "exit" | "spring" | "linear";

const EASES: Record<EaseToken, string> = { standard: "", enter: "", exit: "", spring: "", linear: "none" };
for (const name of ["standard", "enter", "exit", "spring"] as const) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(MOTION.easing[name]);
  // CustomEase takes the four control-point numbers of a cubic-bezier.
  if (m) {
    CustomEase.create(`vegas-${name}`, m[1]!.replace(/\s/g, ""));
    EASES[name] = `vegas-${name}`;
  } else EASES[name] = "none";
}

/** The token curve as a GSAP ease name. */
export function ease(token: EaseToken): string {
  return EASES[token];
}

function systemReduced(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The personal speed multiplier (Off 0, Normal 1, Fast 0.6); reduced motion in the system forces 0. */
export function motionSpeed(): number {
  return systemReduced() ? 0 : speedFactor(getPrefs().animation);
}

/** True when animations run their reduced variants. */
export function reducedMotion(): boolean {
  return motionSpeed() === 0;
}

/** A token duration (ms) at the current speed, in GSAP seconds. */
export function seconds(ms: number): number {
  return (ms * motionSpeed()) / 1000;
}

const D = MOTION.duration;

/** Reduced variant shared by most items: opacity 0 → 1 over `s` (120 ms), never scaled away. */
export function fadeIn(el: Element, delayMs = 0): gsap.core.Tween {
  return gsap.fromTo(el, { opacity: 0, transition: "none" }, { opacity: 1, duration: D.s / 1000, delay: delayMs / 1000, ease: ease("standard"), clearProps: "opacity,transition" });
}

/**
 * #1 Board card: drops 16 px into its slot (`deal`, enter), then turns face up (`flip`, standard) by narrowing to
 * the edge over a card back and widening again face up. `cover` is the card-back layer inside the card.
 */
export function dealAndFlip(card: Element, cover: Element | null, delayMs: number): gsap.core.Timeline | gsap.core.Tween {
  if (reducedMotion()) return fadeIn(card, 0);
  const tl = gsap.timeline({ delay: delayMs / 1000 });
  // The card's own CSS transitions would fight the per-frame updates: off while it moves, restored after.
  gsap.set(card, { transition: "none", y: -16, opacity: 0 });
  tl.to(card, { y: 0, opacity: 1, duration: seconds(D.deal), ease: ease("enter") });
  if (cover) {
    tl.set(cover, { opacity: 1 }, 0);
    tl.to(card, { scaleX: 0, duration: seconds(D.flip / 2), ease: ease("standard") });
    tl.set(cover, { opacity: 0 });
    tl.to(card, { scaleX: 1, duration: seconds(D.flip / 2), ease: ease("standard") });
  }
  tl.set(card, { clearProps: "transform,opacity,transition" });
  if (cover) tl.set(cover, { clearProps: "opacity" });
  return tl;
}

/** #5 A shown hand turns face up at its moment (`flip`, standard); reduced: fade. */
export function flipUp(card: Element, cover: Element | null, delayMs: number): gsap.core.Timeline | gsap.core.Tween {
  if (reducedMotion() || !cover) return fadeIn(card, reducedMotion() ? 0 : delayMs);
  const tl = gsap.timeline({ delay: delayMs / 1000 });
  gsap.set(card, { transition: "none" });
  gsap.set(cover, { opacity: 1 });
  tl.to(card, { scaleX: 0, duration: seconds(D.flip / 2), ease: ease("standard") });
  tl.set(cover, { opacity: 0 });
  tl.to(card, { scaleX: 1, duration: seconds(D.flip / 2), ease: ease("standard") });
  tl.set(card, { clearProps: "transform,transition" });
  tl.set(cover, { clearProps: "opacity" });
  return tl;
}

/** #2 Your own hole cards rise 24 px and fade in (`deal`, enter), 60 ms apart (`stagger.dealCard`). */
export function riseIn(cards: readonly Element[], delayMs: number): gsap.core.Tween {
  if (reducedMotion()) return fadeIn(cards[0]!.parentElement ?? cards[0]!, 0);
  return gsap.fromTo(
    cards,
    { y: 24, opacity: 0, transition: "none" },
    { y: 0, opacity: 1, duration: seconds(D.deal), ease: ease("enter"), delay: delayMs / 1000, stagger: seconds(MOTION.stagger.dealCard), clearProps: "transform,opacity,transition" },
  );
}

/** Appear at a moment (opponents' card backs when the deal reaches them, a pill when the chips land). */
export function appearAt(el: Element, delayMs: number): gsap.core.Tween {
  if (reducedMotion()) return fadeIn(el, 0);
  return gsap.fromTo(el, { opacity: 0, transition: "none" }, { opacity: 1, duration: seconds(D.s), delay: delayMs / 1000, ease: ease("standard"), clearProps: "opacity,transition" });
}

/**
 * #2 #3 #4 #7 A sprite travelling between two points on the stage (percent of the stage), then fading at its
 * destination. Not used with reduced motion (the plan has no flights then).
 */
export function travel(el: HTMLElement, from: { x: number; y: number }, to: { x: number; y: number }, opts: { delayMs: number; durationMs: number; ease: EaseToken }): gsap.core.Timeline {
  const tl = gsap.timeline({ delay: opts.delayMs / 1000 });
  tl.set(el, { left: `${from.x}%`, top: `${from.y}%`, xPercent: -50, yPercent: -50, opacity: 1, scale: 1 });
  tl.to(el, { left: `${to.x}%`, top: `${to.y}%`, scale: 0.92, duration: opts.durationMs / 1000, ease: ease(opts.ease) });
  tl.to(el, { opacity: 0, duration: D.xs / 1000, ease: ease("exit") });
  return tl;
}

/**
 * Chips returned ("+50 back"): the pill rises in (`s`, enter), holds for `bannerHold` and fades (`s`, exit). Shown
 * even with reduced motion (it is information), without the rise.
 */
export function floatLabel(el: HTMLElement, delayMs: number): gsap.core.Timeline {
  const reduced = reducedMotion();
  const tl = gsap.timeline({ delay: delayMs / 1000 });
  tl.set(el, { xPercent: -50, yPercent: -110, opacity: 0 });
  tl.to(el, { opacity: 1, ...(reduced ? {} : { yPercent: -150 }), duration: D.s / 1000, ease: ease("enter") });
  tl.to(el, { opacity: 0, duration: D.s / 1000, ease: ease("exit") }, `+=${D.bannerHold / 1000}`);
  return tl;
}

/** #3 #4 A number counting from one value to another (the pot during the gather, a stack as the chips land). */
export function countUp(el: HTMLElement, from: number, to: number, opts: { delayMs: number; durationMs: number; format: (n: number) => string }): gsap.core.Tween | null {
  if (reducedMotion() || from === to) {
    el.textContent = opts.format(to);
    return null;
  }
  const box = { n: from };
  el.textContent = opts.format(from);
  return gsap.to(box, {
    n: to,
    duration: opts.durationMs / 1000,
    delay: opts.delayMs / 1000,
    ease: ease("standard"),
    onUpdate: () => {
      el.textContent = opts.format(Math.round(box.n));
    },
    onComplete: () => {
      el.textContent = opts.format(to);
    },
  });
}

/** #6 The ranking badge settles from 96 % with its new text (`s`, standard); reduced: instant. */
export function settle(el: Element): gsap.core.Tween | null {
  if (reducedMotion()) return null;
  return gsap.fromTo(el, { scale: 0.96, opacity: 0 }, { scale: 1, opacity: 1, duration: seconds(D.s), ease: ease("standard"), clearProps: "transform,opacity" });
}

/** #10 A bet lands: its pill settles from slightly larger (`m`, standard), more for a raise or an all in; reduced: still. */
export function land(el: Element, delayMs: number, strong: boolean): gsap.core.Tween | null {
  if (reducedMotion()) return null;
  return gsap.fromTo(el, { scale: strong ? 1.16 : 1.08 }, { scale: 1, duration: seconds(D.m), delay: delayMs / 1000, ease: ease("standard"), immediateRender: false, clearProps: "transform" });
}

/** #7 Your cards when you fold: slide down 24 px and fade (`m`, exit), then settle back, dimmed by their state. */
export function foldAway(cards: readonly Element[]): gsap.core.Timeline | null {
  if (reducedMotion()) return null;
  const tl = gsap.timeline();
  gsap.set(cards, { transition: "none" });
  tl.to(cards, { y: 24, opacity: 0, duration: seconds(D.m), ease: ease("exit") });
  tl.to(cards, { y: 0, opacity: 1, duration: seconds(D.s), ease: ease("standard") });
  tl.set(cards, { clearProps: "transform,opacity,transition" });
  return tl;
}

/** #8 Your turn: Fold / Call / Raise fade in where the pre-actions were (`s`, standard); reduced: instant. */
export function crossFadeIn(el: Element): gsap.core.Tween | null {
  if (reducedMotion()) return null;
  return gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: seconds(D.s), ease: ease("standard"), clearProps: "opacity" });
}

/** #9 The dealer button glides from where it was to its new seat (`m`, standard); reduced: it is simply there. */
export function glideFrom(el: HTMLElement, dx: number, dy: number): gsap.core.Tween | null {
  if (reducedMotion() || (dx === 0 && dy === 0)) return null;
  return gsap.fromTo(el, { x: dx, y: dy }, { x: 0, y: 0, duration: seconds(D.m), ease: ease("standard"), clearProps: "transform" });
}

/** A newer snapshot replaces the moment: jump each animation to its end state, then drop it. */
export function finish(anims: readonly (gsap.core.Animation | null)[]): void {
  for (const a of anims) a?.progress(1).kill();
}
