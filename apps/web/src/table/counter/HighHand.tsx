// The new-high-hand notice (docs/design-system/screens/H10HighHand.md): desktop top-right notice slot, phone over the
// bottom of the console. Shown for the hand the high hand was made in, until closed. Recognition only, no chips.
import type { TableView } from "@vegas/protocol";
import { useState } from "react";
import type { Frame } from "../../game/seating";
import { newHighHand } from "../../game/tableModel";
import { HighHandCard } from "../../ui/panels";

export function HighHand({ view, frame }: { readonly view: TableView; readonly frame: Frame }) {
  const [closed, setClosed] = useState<number | null>(null);
  const high = newHighHand(view);
  if (!high || closed === view.handNumber) return null;
  const phone = frame === "phone";
  return (
    <div className={phone ? "t-approval t-approval--phone-high" : "t-approval"}>
      <HighHandCard phone={phone} holder={high.holder} hand={high.hand} onClose={() => setClosed(view.handNumber)} />
    </div>
  );
}
