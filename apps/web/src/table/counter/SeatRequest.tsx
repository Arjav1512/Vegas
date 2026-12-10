// Seat request (docs/design-system/screens/S2SeatRequest.md): your name and buy-in for an open seat. Desktop popover
// anchored to the seat; phone sheet over a scrim. The request and its validation are unchanged (REQUEST_SEAT, RQ-44:
// at least the minimum, no maximum). "Sit with away set" was dropped (RQ-77).
import type { TableView } from "@vegas/protocol";
import { useState } from "react";
import { anchorSeat, requestPopover, seatSlots, type Frame } from "../../game/seating";
import { buyInError, parseWhole } from "../../lib/validate";
import { Button, Field } from "../../ui/controls";
import { SeatRequestFrame } from "../../ui/panels";
import type { useTableSocket } from "../useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];
const LAST_NICK = "vegas.nickname";

export function SeatRequest({ view, seat, frame, onClose, send }: { view: TableView; seat: number; frame: Frame; onClose: () => void; send: Send }) {
  const min = view.config.minBuyIn;
  const [nickname, setNickname] = useState(view.you.nickname || (typeof localStorage === "undefined" ? "" : (localStorage.getItem(LAST_NICK) ?? "")));
  const [stack, setStack] = useState(String(Math.max(min, view.config.bigBlind * 100)));
  const [busy, setBusy] = useState(false);
  const nickTrim = nickname.trim();
  const nickError = nickTrim.length > 0 && ([...nickTrim].length < 2 || [...nickTrim].length > 20) ? "2–20 characters." : null;
  const stackError = buyInError(stack, min);
  const valid = [...nickTrim].length >= 2 && !nickError && !stackError;
  const host = view.seats.find((s) => s.player?.isHost)?.player?.nickname;
  const instant = view.you.isHost || view.config.autoApprove;
  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    localStorage.setItem(LAST_NICK, nickTrim);
    const r = await send({ type: "REQUEST_SEAT", seat, nickname: nickTrim, stack: parseWhole(stack)!, away: false });
    setBusy(false);
    if (r.type === "ACK") onClose();
  };
  const presets = [min, min * 2, min * 5];
  const fields = (
    <>
      <Field label="Your name" value={nickname} autoFocus maxLength={20} placeholder="e.g. Kabir" error={nickError} onChange={(e) => setNickname(e.target.value)} />
      <Field
        label="Buy-in"
        labelMeta={
          <>
            Min <span className="num">{min}</span> · no maximum
          </>
        }
        size="large"
        numeric
        value={stack}
        error={stack !== "" ? stackError : null}
        onChange={(e) => setStack(e.target.value.replace(/\s/g, ""))}
      />
      <div className="c-seatreq__presets" role="group" aria-label="Buy-in presets">
        {presets.map((v, i) => (
          <Button key={v} size="m" selected={stack === String(v)} onClick={() => setStack(String(v))}>
            {i === 0 ? `Min ${v}` : v}
          </Button>
        ))}
      </div>
    </>
  );
  // SPEC-GAP: the design only draws the host-approves line; a seat you get at once (host, auto-approve) says so.
  const note = instant ? "You'll be seated straight away." : host ? `${host}, the host, approves seats.` : "The host approves seats.";
  if (frame === "phone") {
    return (
      <div className="t-sheet-layer">
        <div className="c-scrim c-scrim--medium" onClick={onClose} aria-hidden="true" />
        <div className="t-sheet-at" style={{ height: 448 /* 396 to the bottom at full size */ }}>
          <SeatRequestFrame phone seat={seat} note={note} onClose={onClose} onRequest={() => void submit()} busy={busy} canRequest={valid}>
            {fields}
          </SeatRequestFrame>
        </div>
      </div>
    );
  }
  const slot = seat === anchorSeat(view) ? null : (seatSlots(view.config.maxSeats, anchorSeat(view)).get(seat) ?? null);
  const at = requestPopover(slot);
  return (
    <div className="t-popover-at" style={{ left: at.left, top: at.top }}>
      <SeatRequestFrame seat={seat} note={note} onClose={onClose} onRequest={() => void submit()} busy={busy} canRequest={valid} arrow={at.arrow}>
        {fields}
      </SeatRequestFrame>
    </div>
  );
}
