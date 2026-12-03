import type { ParticipantView, TableView } from "@vegas/protocol";
import { useState } from "react";
import { formatChips } from "../lib/amount";
import { actionsFor, adjustError, displayName, STATUS_LABEL } from "../game/players";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

/** Host and co-hosts: every participant with stack and status; edit stack, co-host, mute, remove (HOST-005…011). */
export function PlayersTab({ view, send }: { view: TableView; send: Send }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ParticipantView | null>(null);
  if (view.players.length === 0) return <p className="hint">Only the host and co-hosts can manage players.</p>;
  return (
    <>
      <ul className="player-list" aria-label="Players">
        {view.players.map((p) => {
          const can = actionsFor(view, p);
          return (
            <li key={p.alias} className="player-item">
              <div className="player-main">
                <span className={`presence${p.connected ? " on" : ""}`} aria-label={p.connected ? "Connected" : "Disconnected"} />
                <div>
                  <strong>{displayName(p)}</strong>
                  {p.isHost && <span className="tag">host</span>}
                  {p.isCohost && <span className="tag">co-host</span>}
                  {p.muted && <span className="tag">muted</span>}
                  <div className="hint">
                    {STATUS_LABEL[p.status]}
                    {p.seat !== null && ` · seat ${p.seat} · ${formatChips(p.stack)} chips`}
                  </div>
                </div>
              </div>
              <div className="player-actions">
                {can.editStack && (
                  <button className="btn btn-small" aria-expanded={editing === p.alias} onClick={() => setEditing(editing === p.alias ? null : p.alias)}>
                    Edit stack
                  </button>
                )}
                {can.cohost && (
                  <button className="btn btn-small" onClick={() => void send({ type: "SET_COHOST", alias: p.alias, on: !p.isCohost })}>
                    {p.isCohost ? "Remove co-host" : "Make co-host"}
                  </button>
                )}
                {can.mute && (
                  <button className="btn btn-small" onClick={() => void send({ type: "MUTE", alias: p.alias, on: !p.muted })}>
                    {p.muted ? "Unmute" : "Mute"}
                  </button>
                )}
                {can.remove && (
                  <button className="btn btn-small btn-danger" onClick={() => setRemoving(p)}>
                    Remove
                  </button>
                )}
              </div>
              {editing === p.alias && <StackEditor key={p.alias} player={p} view={view} send={send} onDone={() => setEditing(null)} />}
            </li>
          );
        })}
      </ul>
      {removing && (
        <div className="dialog-backdrop" onClick={() => setRemoving(null)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="remove-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="remove-title">Remove {displayName(removing)}?</h2>
            <p className="hint">{removing.seat !== null ? "They are cashed out when the current hand ends and" : "They"} can't come back from this tab. They could use the invite link again.</p>
            <div className="dialog-actions">
              <button className="btn btn-fold" onClick={() => setRemoving(null)}>
                Cancel
              </button>
              <button
                className="btn btn-reject"
                onClick={() => {
                  void send({ type: "REMOVE_PLAYER", alias: removing.alias });
                  setRemoving(null);
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StackEditor({ player, view, send, onDone }: { player: ParticipantView; view: TableView; send: Send; onDone: () => void }) {
  const [stack, setStack] = useState(String(player.stack));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const error = adjustError(stack, reason, player.stack);
  const inHand = view.hand !== null && view.hand.status !== "CLOSED" && view.hand.seats.some((s) => s.seat === player.seat);
  const submit = async () => {
    if (error) return;
    setBusy(true);
    const r = await send({ type: "ADJUST_STACK", alias: player.alias, stack: Number(stack), reason: reason.trim() });
    setBusy(false);
    if (r.type === "ACK") onDone();
  };
  return (
    <form
      className="stack-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className="field">
        New stack
        <input inputMode="numeric" value={stack} onChange={(e) => setStack(e.target.value.trim())} autoFocus />
      </label>
      <label className="field">
        Reason (everyone sees it)
        <input value={reason} maxLength={80} placeholder="For example: paid in cash" onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && stack !== String(player.stack) && <span className="field-error">{error}</span>}
      <p className="hint">{inHand ? "They're in a hand: the change is applied when it ends." : "Counts as a buy-in correction, so the ledger stays even."}</p>
      <div className="dialog-actions">
        <button type="button" className="btn btn-fold" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || error !== null}>
          Save stack
        </button>
      </div>
    </form>
  );
}
