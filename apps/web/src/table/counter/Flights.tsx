// Chips and cards in flight between seats, bet spots and the pot, drawn with Counter parts: the chip glyph
// (components/chip-trail.md: 24, phone 20), a card back, and the neutral amount pill for chips returned. Played by
// lib/motion.ts (GSAP, ADR 0004) on motion-token durations and curves from the plan (lib/cuePlan.ts). The plan has
// no flights when animation is off, so reduced motion shows none. Animations #2, #3, #4 and #7.
import { useLayoutEffect, useRef } from "react";
import type { Flight, FloatLabel } from "../../lib/cuePlan";
import { floatLabel, travel } from "../../lib/motion";
import { AmountPill } from "../../ui/controls";
import { ChipGlyph } from "../../ui/cards";

/** Chips travel on the felt, under the cards (CounterTable's `chips` layer); cards and amounts above everything. */
export function FlightLayer({ planKey, kind, flights, labels = [], phone }: { planKey: number; kind: Flight["kind"]; flights: readonly Flight[]; labels?: readonly FloatLabel[]; phone?: boolean | undefined }) {
  return (
    <div className="t-flights" aria-hidden="true">
      {flights.map((f, i) => f.kind === kind && <FlightSprite key={`${planKey}-f${i}`} flight={f} phone={phone} />)}
      {labels.map((l, i) => (
        <FloatingAmount key={`${planKey}-l${i}`} label={l} phone={phone} />
      ))}
    </div>
  );
}

function FlightSprite({ flight, phone }: { flight: Flight; phone?: boolean | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // React owns this node: never remove it here. The sprite fades out at its destination and is unmounted
    // with the next plan.
    const tl = travel(el, flight.from, flight.to, { delayMs: flight.at, durationMs: flight.duration, ease: flight.ease });
    return () => void tl.kill();
  }, [flight]);
  return (
    // data-to: where it lands, in % of the stage (the short-phone test reads it: a starved browser may finish the
    // flight before painting a frame of it).
    <div ref={ref} className="t-flight" data-kind={flight.kind} data-to={`${flight.to.x},${flight.to.y}`} style={{ left: `${flight.from.x}%`, top: `${flight.from.y}%` }}>
      {flight.kind === "card" ? <span className="c-back t-flight__card" /> : <ChipGlyph size={phone ? 20 : 24} />}
    </div>
  );
}

function FloatingAmount({ label, phone }: { label: FloatLabel; phone?: boolean | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tl = floatLabel(el, label.at);
    return () => void tl.kill();
  }, [label]);
  return (
    <div ref={ref} className="t-flight" style={{ left: `${label.pos.x}%`, top: `${label.pos.y}%` }}>
      {/* SPEC-GAP: the floating "+50 back" is not drawn; the neutral amount pill is used for chips returned. */}
      <AmountPill variant={label.tone === "win" ? "win" : "neutral"} phone={phone}>
        {label.text}
      </AmountPill>
    </div>
  );
}
