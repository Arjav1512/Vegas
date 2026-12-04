import type { TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import { cardLabel } from "../lib/cards";
import { secondsLeft } from "../game/hand";
import { Card } from "./Card";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

function useSecondsLeft(deadline: number, serverNow: () => number): number {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, [serverNow]);
  return secondsLeft(deadline, now);
}

/**
 * Pineapple discard step (§9): pick the card to throw away before the flop. Others only see who is still choosing.
 * When time runs out the server discards the third card you were dealt.
 */
export function DiscardPrompt({ view, send, serverNow }: { view: TableView; send: Send; serverNow: () => number }) {
  const d = view.discard!;
  const secs = useSecondsLeft(d.deadline, serverNow);
  const [pick, setPick] = useState<string | null>(null);
  const mine = view.hand?.seats.find((s) => s.seat === view.you.seat)?.cards ?? [];
  const names = new Map(view.seats.filter((s) => s.player).map((s) => [s.seat, s.player!.nickname]));
  if (!view.you.discardPending) {
    return (
      <div className="discard-wait" role="status">
        Discarding: {d.waiting.map((s) => names.get(s) ?? `Seat ${s}`).join(", ")} · {secs}s
      </div>
    );
  }
  return (
    <div className="rit-prompt discard-prompt" role="dialog" aria-label="Discard one card">
      <h2>Discard one card</h2>
      <div className="show-cards-row">
        {mine.map((c) => (
          <button key={c} className={`pick-card${pick === c ? " on" : ""}`} aria-pressed={pick === c} aria-label={cardLabel(c)} onClick={() => setPick(c)}>
            <Card card={c} variant="board" />
          </button>
        ))}
      </div>
      <button className="btn btn-primary" disabled={!pick} onClick={() => pick && void send({ type: "DISCARD", handNumber: view.handNumber, card: pick })}>
        Discard {pick ? cardLabel(pick) : ""}
      </button>
      <p className="hint">{secs}s · If time runs out, your third card is discarded. Nobody else sees which card.</p>
    </div>
  );
}
