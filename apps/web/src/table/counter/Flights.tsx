// Chips and cards in flight between seats, bet spots and the pot (Web Animations API), drawn with Counter parts:
// the chip glyph (components/chip-trail.md: 24, phone 20), a card back, and amount pills for what was won or
// returned. The plan (lib/cuePlan.ts) is empty when animation is off, so reduced motion shows no flights.
import { useLayoutEffect, useRef } from "react";
import type { Flight, FloatLabel } from "../../lib/cuePlan";
import { AmountPill } from "../../ui/controls";
import { ChipGlyph } from "../../ui/cards";

export function FlightLayer({ planKey, flights, labels, phone }: { planKey: number; flights: readonly Flight[]; labels: readonly FloatLabel[]; phone?: boolean | undefined }) {
  return (
    <div className="t-flights" aria-hidden="true">
      {flights.map((f, i) => (
        <FlightSprite key={`${planKey}-f${i}`} flight={f} phone={phone} />
      ))}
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
    const anim = el.animate(
      [
        { left: `${flight.from.x}%`, top: `${flight.from.y}%`, opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
        { left: `${flight.to.x}%`, top: `${flight.to.y}%`, opacity: 1, transform: "translate(-50%, -50%) scale(0.92)", offset: 0.88 },
        { left: `${flight.to.x}%`, top: `${flight.to.y}%`, opacity: 0, transform: "translate(-50%, -50%) scale(0.9)" },
      ],
      { duration: Math.max(1, flight.duration * 1.12), delay: flight.at, easing: "cubic-bezier(.2,.7,.2,1)", fill: "both" },
    );
    return () => anim.cancel();
  }, [flight]);
  return (
    <div ref={ref} className="t-flight" style={{ left: `${flight.from.x}%`, top: `${flight.from.y}%` }}>
      {flight.kind === "card" ? <span className="c-back t-flight__card" /> : <ChipGlyph size={phone ? 20 : 24} />}
    </div>
  );
}

function FloatingAmount({ label, phone }: { label: FloatLabel; phone?: boolean | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const anim = el.animate(
      [
        { opacity: 0, transform: "translate(-50%, -20%) scale(.8)" },
        { opacity: 1, transform: "translate(-50%, -110%) scale(1.06)", offset: 0.2 },
        { opacity: 1, transform: "translate(-50%, -150%) scale(1)", offset: 0.8 },
        { opacity: 0, transform: "translate(-50%, -190%) scale(1)" },
      ],
      { duration: 2200, delay: label.at, easing: "ease-out", fill: "both" },
    );
    return () => anim.cancel();
  }, [label]);
  return (
    <div ref={ref} className="t-flight" style={{ left: `${label.pos.x}%`, top: `${label.pos.y}%` }}>
      {/* SPEC-GAP: the floating "+120" is not drawn; the win (or neutral, for returned chips) amount pill is used. */}
      <AmountPill variant={label.tone === "win" ? "win" : "neutral"} phone={phone}>
        {label.text}
      </AmountPill>
    </div>
  );
}
