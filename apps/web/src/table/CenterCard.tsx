import type { TableView } from "@vegas/protocol";
import { useState } from "react";
import { formatChips } from "../lib/amount";
import { copyText } from "../lib/clipboard";
import { invitePath } from "../lib/session";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

/** The big card in the middle of the felt while the game is not running: ready, waiting, paused, ended. */
export function CenterCard({ view, send, onLedger }: { view: TableView; send: Send; onLedger: () => void }) {
  const [copied, setCopied] = useState(false);
  const invite = invitePath(view.tableId);
  const copy = invite ? (
    <button className="btn btn-secondary" onClick={() => void copyText(location.origin + invite).then(setCopied)}>
      {copied ? "Link copied" : "Copy link"}
    </button>
  ) : null;

  if (view.ended) {
    const seated = view.seats.filter((s) => s.player);
    return (
      <div className="center-card" role="status">
        <h2>The session has ended</h2>
        <ul className="final-stacks">
          {seated.map((s) => (
            <li key={s.seat}>
              <span>{s.player!.nickname}</span>
              <strong>{formatChips(s.player!.stack)}</strong>
            </li>
          ))}
        </ul>
        <button className="btn btn-primary" onClick={onLedger}>
          Ledger &amp; settle up
        </button>
        <p className="hint">Play chips only. Settle up outside the app.</p>
      </div>
    );
  }
  if (view.paused && view.status !== "RUNNING") {
    return (
      <div className="center-card" role="status">
        <h2>The host paused the game</h2>
        {view.you.canManage && (
          <button className="btn btn-primary btn-big" onClick={() => void send({ type: "RESUME" })}>
            Resume
          </button>
        )}
      </div>
    );
  }
  if (view.started) return null;
  if (view.you.canManage) {
    return (
      <div className="center-card" role="status">
        <h2>{view.canStart ? "Your table is ready" : "Waiting for players"}</h2>
        <div className="center-card-row">
          {view.canStart && (
            <div>
              <p>Ready to start?</p>
              <div className="center-card-buttons">
                <button className="btn btn-primary btn-big" onClick={() => void send({ type: "START" })}>
                  ▶ Start game
                </button>
                {view.canShuffle && (
                  <button className="btn btn-fold" onClick={() => void send({ type: "SHUFFLE_SEATS" })}>
                    Shuffle seats
                  </button>
                )}
              </div>
            </div>
          )}
          <div>
            <p>{view.canStart ? "Missing someone?" : "Share the link and take a seat."}</p>
            {copy}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="center-card" role="status">
      <h2>Waiting for others</h2>
      <p>{view.you.seat === null ? (view.you.request ? "Your seat request is with the host." : "Pick a seat to sit down.") : "The host will start the game."}</p>
      {copy}
    </div>
  );
}
