// Edit stack (docs/design-system/screens/P6EditStack.md): current → new stack with a delta pill, a required reason
// from chips (NEW) plus a note, logged with the host's name and applied before the next hand. The reason sent to the
// server is the chip, then the note ("Correction: pot pushed to the wrong seat"), within the 80-character limit.
import type { ParticipantView, TableView } from "@vegas/protocol";
import { useState } from "react";
import type { Frame } from "../../game/seating";
import { adjustError, displayName } from "../../game/players";
import { AmountPill, Button, Chip, Field } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Dialog, Sheet } from "../../ui/panels";
import { Avatar } from "../../ui/table";
import type { useTableSocket } from "../useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

export const REASONS = ["Correction", "Missed payout", "Prize", "Other"] as const;
export type Reason = (typeof REASONS)[number];

/** The reason text sent with ADJUST_STACK: "Other" needs a note; otherwise the note follows the chip. */
export function reasonText(chip: Reason | null, note: string): string {
  const n = note.trim();
  if (!chip) return n;
  if (chip === "Other") return n;
  return n ? `${chip}: ${n.charAt(0).toLowerCase()}${n.slice(1)}` : chip;
}

export function StackEditor({ player, send, frame, onClose, initial }: { view?: TableView; player: ParticipantView; send: Send; frame: Frame; onClose: () => void; initial?: { stack: string; chip: Reason; note: string } | undefined }) {
  const [stack, setStack] = useState(initial?.stack ?? String(player.stack));
  const [chip, setChip] = useState<Reason | null>(initial?.chip ?? null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [busy, setBusy] = useState(false);
  const reason = reasonText(chip, note);
  const error = chip === null && !note.trim() ? "Choose a reason." : adjustError(stack, reason, player.stack);
  const delta = /^\d+$/.test(stack) ? Number(stack) - player.stack : 0;
  const deltaText = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "";
  const save = async () => {
    if (error) return;
    setBusy(true);
    const r = await send({ type: "ADJUST_STACK", alias: player.alias, stack: Number(stack), reason });
    setBusy(false);
    if (r.type === "ACK") onClose();
  };
  const phone = frame === "phone";
  const body = (
    <form
      id="edit-stack"
      className="t-editstack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="t-editstack__who">
        <Avatar name={player.nickname} size={40} player={player.seat} />
        <span>
          <span className="t-editstack__name">{displayName(player)}</span>
          <span className="t-editstack__current">
            Current stack <span className="num">{player.stack}</span>
          </span>
        </span>
      </div>
      <div className="t-editstack__amount">
        <Field label="New stack" size="large" numeric inputMode="numeric" value={stack} onChange={(e) => setStack(e.target.value.replace(/[^0-9]/g, ""))} />
        {deltaText && <AmountPill variant="neutral">{deltaText}</AmountPill>}
      </div>
      <div className="t-editstack__reason">
        <span className="t-editstack__label">
          Reason <span className="t-editstack__req">(required)</span>
        </span>
        <div className="t-settings__chips" role="radiogroup" aria-label="Reason">
          {REASONS.map((r) => (
            <Chip key={r} kind="radio" on={chip === r} onClick={() => setChip(chip === r ? null : r)}>
              {r}
            </Chip>
          ))}
        </div>
        <Field label="Note" hideLabel maxLength={80} placeholder={chip === "Other" ? "What happened (required)" : "Add a note (optional)"} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p className="t-editstack__fine">
        <Icon name="ledger" size={14} />
        Logged in the ledger and hand log with your name. Applies before the next hand.
      </p>
    </form>
  );
  const footer = (
    <>
      <Button variant={phone ? "secondary" : "ghost"} size={phone ? "l" : "default"} onClick={onClose}>
        Cancel
      </Button>
      <Button variant="primary" size={phone ? "l" : "default"} type="submit" form="edit-stack" disabled={busy || error !== null}>
        {deltaText ? `Save · ${deltaText}` : "Save"}
      </Button>
    </>
  );
  return phone ? (
    <Sheet title="Edit stack" variant="dialog" top={300} onClose={onClose} footer={footer}>
      {body}
    </Sheet>
  ) : (
    <Dialog title="Edit stack" width={460} onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}
