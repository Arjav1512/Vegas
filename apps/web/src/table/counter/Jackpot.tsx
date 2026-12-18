// Bad beat jackpot (docs/design-system/screens/H9Jackpot.md): a gold alert over a scrim, inside the stage, with who
// gets what (server jackpotHit) and "Continue · 0:08" counting down to the next hand. Continue closes it for this hand.
import type { TableView } from "@vegas/protocol";
import { useState } from "react";
import type { Frame } from "../../game/seating";
import { jackpotRows } from "../../game/tableModel";
import { formatClock } from "../../lib/clock";
import { JackpotContent } from "../../ui/content";
import { Dialog } from "../../ui/panels";

function mmss(ms: number): string {
  return formatClock(Math.ceil(ms / 1000));
}

export function Jackpot({ view, frame, now }: { readonly view: TableView; readonly frame: Frame; readonly now: number }) {
  const [closed, setClosed] = useState<number | null>(null);
  const model = jackpotRows(view);
  if (!model || closed === view.handNumber) return null;
  const phone = frame === "phone";
  return (
    <div className={phone ? "t-jackpot t-jackpot--phone" : "t-jackpot"}>
      <Dialog title={`Bad beat jackpot, ${model.total.toLocaleString("en-US")}`} variant="prize" contained hideTitle width={phone ? 358 : 520}>
        <JackpotContent phone={phone} amount={model.total} rows={model.rows} countdown={view.nextHandAt ? mmss(view.nextHandAt - now) : "0:00"} onContinue={() => setClosed(view.handNumber)} />
      </Dialog>
    </div>
  );
}
