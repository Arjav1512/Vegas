import { chipBreakdown } from "../lib/chips";
import type { Reaction } from "@vegas/protocol";
import { useLayoutEffect, useRef } from "react";
import type { Flight, FloatLabel } from "../lib/cuePlan";
import type { Point } from "../lib/layout";

/** Chips and cards in flight between seats, bet spots and the pot (Web Animations API). */
export function FlightLayer({ planKey, flights, labels }: { planKey: number; flights: readonly Flight[]; labels: readonly FloatLabel[] }) {
  return (
    <div className="fx-layer" aria-hidden="true">
      {flights.map((f, i) => (
        <FlightSprite key={`${planKey}-f${i}`} flight={f} />
      ))}
      {labels.map((l, i) => (
        <FloatingText key={`${planKey}-l${i}`} label={l} />
      ))}
    </div>
  );
}

function FlightSprite({ flight }: { flight: Flight }) {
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
    <div ref={ref} className={`flight flight-${flight.kind}`} style={{ left: `${flight.from.x}%`, top: `${flight.from.y}%` }}>
      {flight.kind === "card" ? <span className="card card-mini card-back" /> : <ChipStack amount={flight.amount ?? 0} />}
    </div>
  );
}

function FloatingText({ label }: { label: FloatLabel }) {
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
    <div ref={ref} className={`float-label float-${label.tone}`} style={{ left: `${label.pos.x}%`, top: `${label.pos.y}%` }}>
      {label.text}
    </div>
  );
}

/** A short stack of chips by denomination (decorative: the number is always shown beside it). Original SVG. */
export function ChipStack({ amount }: { amount: number }) {
  const chips = chipBreakdown(amount);
  const rx = 18;
  const ry = 6.5;
  const t = 4.5;
  const h = 2 * ry + t * chips.length + 2;
  return (
    <svg className="chipstack" viewBox={`0 0 40 ${h}`} aria-hidden="true">
      {chips.map((d, i) => {
        const cy = h - 1 - ry - t - i * t;
        return (
          <g key={i}>
            <path d={`M${20 - rx} ${cy} v${t} a${rx} ${ry} 0 0 0 ${2 * rx} 0 v${-t} z`} fill={d.face} />
            <path d={`M${20 - rx} ${cy} v${t} a${rx} ${ry} 0 0 0 ${2 * rx} 0 v${-t} z`} fill="rgba(0,0,0,0.28)" />
            {[-12, -4, 4, 12].map((x) => (
              <rect key={x} x={20 + x - 1.6} y={cy + ry * 0.15} width={3.2} height={t + ry * 0.7} fill={d.edge} opacity={0.9} />
            ))}
            <ellipse cx={20} cy={cy} rx={rx} ry={ry} fill={d.face} />
            <ellipse cx={20} cy={cy} rx={rx - 2.2} ry={ry - 0.9} fill="none" stroke={d.edge} strokeWidth={2.2} strokeDasharray="4.2 5.2" />
            <ellipse cx={20} cy={cy} rx={rx * 0.52} ry={ry * 0.52} fill="none" stroke={d.edge} strokeOpacity={0.55} strokeWidth={0.9} />
            <ellipse cx={20} cy={cy - ry * 0.25} rx={rx * 0.8} ry={ry * 0.4} fill="rgba(255,255,255,0.12)" />
          </g>
        );
      })}
    </svg>
  );
}

export interface LiveReaction {
  readonly id: string;
  readonly seat: number;
  readonly emoji: Reaction;
}

/** Reactions float up from the sender's seat for everyone (design.md §4.13). */
export function ReactionLayer({ reactions, positions }: { reactions: readonly LiveReaction[]; positions: ReadonlyMap<number, Point> }) {
  return (
    <div className="fx-layer" aria-live="polite">
      {reactions.map((r) => {
        const p = positions.get(r.seat);
        if (!p) return null;
        return (
          <div key={r.id} className="reaction" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
            <span role="img" aria-label={`Reaction ${r.emoji}`}>
              {r.emoji}
            </span>
          </div>
        );
      })}
    </div>
  );
}
