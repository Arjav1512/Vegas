// Host approval (docs/design-system/screens/S3HostApproval.md, S3bHostApprovalCollapsed.md): the host or a co-host
// answers seat requests. Desktop card in the top-right slot; phone card docked over the console bottom that collapses
// to the header badge (and does so by itself when it is your turn). Answers go out as ANSWER_SEAT_REQUEST, unchanged;
// with "Don't ask again" on, the answer also turns on auto-approve.
import type { TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import type { Frame } from "../../game/seating";
import { buyInError, parseWhole } from "../../lib/validate";
import { Field } from "../../ui/controls";
import { ApprovalCard } from "../../ui/panels";
import type { useTableSocket } from "../useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];

export function HostApproval({ view, frame, send, collapsed, onCollapse }: { view: TableView; frame: Frame; send: Send; collapsed: boolean; onCollapse: () => void }) {
  const req = view.requests[0];
  const [stack, setStack] = useState(req ? String(req.stack) : "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dontAsk, setDontAsk] = useState(false);
  useEffect(() => {
    setStack(req ? String(req.stack) : "");
    setEditing(false);
  }, [req?.alias]);
  if (!req || !view.you.canManage) return null;
  const phone = frame === "phone";
  if (phone && collapsed) return null;
  const error = buyInError(stack, view.config.minBuyIn);
  const answer = async (accept: boolean) => {
    setBusy(true);
    await send({ type: "ANSWER_SEAT_REQUEST", alias: req.alias, accept, ...(accept ? { stack: parseWhole(stack)! } : {}), ...(dontAsk ? { autoApprove: true } : {}) });
    setBusy(false);
  };
  // SPEC-GAP: "Edit buy-in" is drawn but not its edit state; it opens an amount field in the card.
  const editor = editing ? (
    <div className="c-notice__editor">
      <Field label="Buy-in" hideLabel size="compact" numeric autoFocus value={stack} error={error} onChange={(e) => setStack(e.target.value.replace(/\s/g, ""))} />
    </div>
  ) : null;
  return (
    <div className={phone ? "t-approval t-approval--phone" : "t-approval"}>
      <ApprovalCard
        phone={phone}
        name={req.nickname}
        seat={req.seat}
        buyIn={parseWhole(stack) ?? req.stack}
        more={view.requests.length > 1 ? view.requests.length - 1 : undefined}
        busy={busy}
        canApprove={error === null}
        onApprove={() => void answer(true)}
        onDeny={() => void answer(false)}
        onEdit={() => setEditing((e) => !e)}
        onCollapse={onCollapse}
        editor={editor}
        dontAsk={dontAsk}
        onDontAsk={setDontAsk}
      />
    </div>
  );
}
