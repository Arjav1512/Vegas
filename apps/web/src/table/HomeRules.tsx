import type { TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import { cardLabel } from "../lib/cards";
import { ritVoteLines, secondsLeft } from "../game/hand";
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

/** Run it twice (RQ-45): everyone sees the votes as they come in; players in the pot answer Yes or No within 10 s. */
export function RitPrompt({ view, send, serverNow }: { view: TableView; send: Send; serverNow: () => number }) {
  const rit = view.rit!;
  const secs = useSecondsLeft(rit.deadline, serverNow);
  const vote = (v: boolean) => void send({ type: "RIT_VOTE", handNumber: view.handNumber, vote: v });
  return (
    <div className="rit-prompt" role="dialog" aria-label="Run it twice?">
      <h2>Run it twice?</h2>
      <ul className="rit-votes" aria-label="Votes">
        {ritVoteLines(view).map((l) => (
          <li key={l.name}>
            <strong>{l.name}</strong> {l.text}
          </li>
        ))}
      </ul>
      {view.you.ritPending ? (
        <div className="rit-buttons">
          <button className="btn btn-fold" onClick={() => vote(false)}>
            Once
          </button>
          <button className="btn btn-primary" onClick={() => vote(true)}>
            Twice
          </button>
        </div>
      ) : null}
      <p className="hint">
        {secs}s · Everyone must agree; no answer counts as once.
      </p>
    </div>
  );
}

/** After a hand: show some or all of your cards (§15.5) and ask for the rabbit hunt (§15.4). */
export function PostHandActions({ view, send }: { view: TableView; send: Send }) {
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const mine = view.hand?.seats.find((s) => s.seat === view.you.seat);
  const handNumber = view.handNumber;
  useEffect(() => {
    setPicking(false);
    setChosen([]);
  }, [handNumber]);
  if (!view.you.canShow && !view.you.canRabbit) return null;
  const hidden = (mine?.cards ?? []).filter((c) => !mine?.shownCards.includes(c));
  const show = (cards: string[]) => {
    if (cards.length) void send({ type: "SHOW_CARDS", handNumber, cards });
    setPicking(false);
    setChosen([]);
  };
  return (
    <div className="post-hand" role="group" aria-label="After the hand">
      {view.you.canShow && !picking && (
        <>
          <button className="btn btn-secondary" onClick={() => show(hidden)}>
            Show cards
          </button>
          {hidden.length > 1 && (
            <button className="btn btn-secondary" onClick={() => setPicking(true)}>
              Show some…
            </button>
          )}
        </>
      )}
      {picking && (
        <div className="show-picker">
          {hidden.map((c) => (
            <button key={c} className={`pick-card${chosen.includes(c) ? " on" : ""}`} aria-pressed={chosen.includes(c)} aria-label={cardLabel(c)} onClick={() => setChosen((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}>
              <Card card={c} variant="board" />
            </button>
          ))}
          <button className="btn btn-primary" disabled={chosen.length === 0} onClick={() => show(chosen)}>
            Show {chosen.length || ""}
          </button>
          <button className="btn btn-fold" onClick={() => setPicking(false)}>
            Cancel
          </button>
        </div>
      )}
      {view.you.canRabbit && (
        <button className="btn btn-secondary" onClick={() => void send({ type: "RABBIT_HUNT", handNumber })}>
          Rabbit hunt
        </button>
      )}
    </div>
  );
}
