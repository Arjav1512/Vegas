import type { SeatRequestView, TableView } from "@vegas/protocol";
import { useState } from "react";
import { formatChips } from "../lib/amount";
import { buyInError, parseWhole } from "../lib/validate";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];
const LAST_NICK = "vegas.nickname";

/** "Sit" popover: nickname, intended stack, sit with away set, 18+, Request seat (design.md §5.2). */
export function SeatPopover({ view, seat, onClose, send }: { view: TableView; seat: number; onClose: () => void; send: Send }) {
  const [nickname, setNickname] = useState(view.you.nickname || localStorage.getItem(LAST_NICK) || "");
  const [stack, setStack] = useState(String(Math.max(view.config.minBuyIn, view.config.bigBlind * 100)));
  const [away, setAway] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const nickTrim = nickname.trim();
  const nickError = nickTrim.length > 0 && ([...nickTrim].length < 2 || [...nickTrim].length > 20) ? "2–20 characters." : null;
  const stackError = buyInError(stack, view.config.minBuyIn);
  const valid = [...nickTrim].length >= 2 && !nickError && !stackError && adult;
  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    localStorage.setItem(LAST_NICK, nickTrim);
    const r = await send({ type: "REQUEST_SEAT", seat, nickname: nickTrim, stack: parseWhole(stack)!, away, ageConfirmed: true });
    setBusy(false);
    if (r.type === "ACK") onClose();
  };
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <form className="dialog seat-dialog" role="dialog" aria-modal="true" aria-labelledby="seat-title" onClick={(e) => e.stopPropagation()} onSubmit={(e) => (e.preventDefault(), void submit())}>
        <h2 id="seat-title">Seat {seat}</h2>
        <label className={nickError ? "field field-invalid" : "field"}>
          Your nickname
          <input value={nickname} autoFocus maxLength={20} onChange={(e) => setNickname(e.target.value)} />
          {nickError && <span className="field-error">{nickError}</span>}
        </label>
        <label className={stackError ? "field field-invalid" : "field"}>
          Intended stack (at least {formatChips(view.config.minBuyIn)})
          <input value={stack} inputMode="numeric" onChange={(e) => setStack(e.target.value.replace(/\s/g, ""))} />
          {stackError && <span className="field-error">{stackError}</span>}
        </label>
        <label className="check">
          <input type="checkbox" checked={away} onChange={(e) => setAway(e.target.checked)} />
          Sit with away set
        </label>
        <label className="check">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />I am 18 or older
        </label>
        <p className="hint">{view.you.isHost || view.config.autoApprove ? "You'll be seated straight away." : "The host approves seat requests."} Play chips only.</p>
        <div className="dialog-actions">
          <button type="button" className="btn btn-fold" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-big" disabled={!valid || busy}>
            Request seat
          </button>
        </div>
      </form>
    </div>
  );
}

/** Shown to a player while their request waits. */
export function RequestPending({ view, send }: { view: TableView; send: Send }) {
  if (!view.you.request) return null;
  return (
    <div className="request-pending" role="status">
      <span>
        Seat {view.you.request.seat} requested. Waiting for the host to approve.
      </span>
      <button className="btn btn-fold" onClick={() => void send({ type: "CANCEL_SEAT_REQUEST" })}>
        Cancel request
      </button>
    </div>
  );
}

/** Host popup: "<name> wants to join", editable stack, Accept / Reject, "don't ask again" (auto-approve). */
export function HostRequestModal({ view, send }: { view: TableView; send: Send }) {
  const req: SeatRequestView | undefined = view.requests[0];
  return req ? <RequestCard key={req.alias} req={req} view={view} send={send} /> : null;
}

function RequestCard({ req, view, send }: { req: SeatRequestView; view: TableView; send: Send }) {
  const [stack, setStack] = useState(String(req.stack));
  const [dontAsk, setDontAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const error = buyInError(stack, view.config.minBuyIn);
  const answer = async (accept: boolean) => {
    setBusy(true);
    await send({ type: "ANSWER_SEAT_REQUEST", alias: req.alias, accept, ...(accept ? { stack: parseWhole(stack)! } : {}), ...(dontAsk ? { autoApprove: true } : {}) });
    setBusy(false);
  };
  return (
    <div className="dialog-backdrop">
      <div className="dialog request-dialog" role="alertdialog" aria-modal="true" aria-labelledby="req-title">
        <div className="req-head">
          <span className="avatar small" aria-hidden="true">
            {req.nickname.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <h2 id="req-title">{req.nickname}</h2>
            <p className="hint">
              wants to join in seat {req.seat}
              {req.away ? " (sitting out)" : ""}
              {view.requests.length > 1 ? ` · ${view.requests.length - 1} more waiting` : ""}
            </p>
          </div>
        </div>
        <label className={error ? "field field-invalid" : "field"}>
          Stack
          <input value={stack} inputMode="numeric" onChange={(e) => setStack(e.target.value.replace(/\s/g, ""))} />
          {error && <span className="field-error">{error}</span>}
        </label>
        <label className="check">
          <input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk(e.target.checked)} />
          Don't ask again (approve everyone automatically)
        </label>
        <div className="dialog-actions">
          <button className="btn btn-reject" disabled={busy} onClick={() => void answer(false)}>
            Reject
          </button>
          <button className="btn btn-primary btn-big" disabled={busy || error !== null} onClick={() => void answer(true)}>
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
