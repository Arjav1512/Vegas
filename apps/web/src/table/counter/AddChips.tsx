// Add chips (docs/design-system/screens/P13AddChips.md): amount with +N presets, the new stack, and when it applies:
// before the next hand (at once between hands). The host and co-hosts need no approval; with "Approve added chips"
// on, anyone else waits for one of them (the card in HostApproval). Desktop dialog, phone sheet.
import type { TableView } from "@vegas/protocol";
import { useState } from "react";
import type { Frame } from "../../game/seating";
import { buyInError } from "../../lib/validate";
import { Button, Field } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Dialog, Sheet } from "../../ui/panels";
import type { useTableSocket } from "../useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

/** P13 note: when the chips arrive and who approves them. */
export function addChipsNote(view: TableView, midHand: boolean): string {
  const when = midHand ? "Added before the next hand." : "Added now.";
  if (view.you.canManage) return `${when} As ${view.you.isHost ? "host" : "co-host"} you don't need approval. Logged in the ledger.`;
  if (view.config.approveAddedChips) return `${midHand ? "Added before the next hand" : "Added"} once the host or a co-host approves. Logged in the ledger.`;
  return `${when} Logged in the ledger.`;
}

export function AddChips({ view, frame, send, onClose, initial }: { view: TableView; frame: Frame; send: Send; onClose: () => void; initial?: number | undefined }) {
  const min = view.config.minBuyIn;
  const [text, setText] = useState(String(initial ?? min * 2));
  const [busy, setBusy] = useState(false);
  const error = buyInError(text, min);
  const amount = error ? 0 : Number(text);
  const stack = view.seats.find((s) => s.seat === view.you.seat)?.player?.stack ?? 0;
  const midHand = view.hand !== null && view.hand.status !== "CLOSED" && view.hand.seats.some((s) => s.seat === view.you.seat);
  const presets = [1, 2, 5].map((m) => min * m);
  const submit = async () => {
    if (error) return;
    setBusy(true);
    const r = await send({ type: "REBUY", amount });
    setBusy(false);
    if (r.type === "ACK") onClose();
  };
  const phone = frame === "phone";
  const waiting = view.you.chipRequest;
  const body = (
    <form
      id="add-chips"
      className="t-addchips"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="t-addchips__row">
        <span>Your stack</span>
        <span className="num">{stack}</span>
      </p>
      <Field label="Amount" size="large" numeric inputMode="numeric" value={text} error={text && error ? error : null} onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, ""))} />
      <div className="c-seatreq__presets" role="group" aria-label="Amount presets">
        {presets.map((p) => (
          <Button key={p} size="m" selected={text === String(p)} onClick={() => setText(String(p))} className="num">
            +{p}
          </Button>
        ))}
      </div>
      <p className="t-addchips__row t-addchips__row--new">
        <span>New stack</span>
        <span className="t-addchips__new num">{stack + amount}</span>
      </p>
      <p className="t-editstack__fine">
        <Icon name="clock" size={14} />
        {addChipsNote(view, midHand)}
      </p>
      {/* SPEC-GAP: a request already waiting for approval is not drawn: a line saying so (a new one replaces it). */}
      {waiting !== null && waiting !== undefined && <p className="t-settings__note">Waiting for approval: {waiting}. Asking again replaces it.</p>}
    </form>
  );
  const footer = (
    <>
      <Button variant={phone ? "secondary" : "ghost"} size={phone ? "l" : "default"} onClick={onClose}>
        Cancel
      </Button>
      <Button variant="primary" size={phone ? "l" : "default"} type="submit" form="add-chips" disabled={busy || error !== null}>
        {error ? "Add chips" : `Add ${amount}`}
      </Button>
    </>
  );
  return phone ? (
    <Sheet title="Add chips" variant="dialog" top={360} onClose={onClose} footer={footer}>
      {body}
    </Sheet>
  ) : (
    <Dialog title="Add chips" width={420} onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}
