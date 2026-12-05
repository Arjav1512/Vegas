// End session (docs/design-system/screens/P14EndSession.md): summary tiles, what happens next, Cancel / End session.
// The current hand finishes first; then everyone sees the final ledger and settle-up (E7). Desktop dialog, phone sheet.
import type { LedgerView } from "@vegas/protocol";
import type { Frame } from "../../game/seating";
import { biggestPot, formatDuration, sessionStart } from "../../game/ledger";
import { Button } from "../../ui/controls";
import { StatTiles } from "../../ui/content";
import { Icon } from "../../ui/Icon";
import { Dialog, Sheet } from "../../ui/panels";

export function EndSession({ ledger, now, frame, onCancel, onEnd }: { ledger: LedgerView | null; now: number; frame: Frame; onCancel: () => void; onEnd: () => void }) {
  const start = sessionStart(ledger);
  const body = (
    <div className="t-endsession">
      <StatTiles
        tiles={[
          { label: "Duration", value: start !== null ? formatDuration(now - start) : "—" },
          { label: "Hands", value: String(ledger?.hands ?? 0) },
          { label: "Players", value: String(ledger?.rows.length ?? 0) },
          { label: "Biggest pot", value: biggestPot(ledger).toLocaleString("en-US") },
        ]}
      />
      <p className="t-dialog__text t-endsession__text">The current hand finishes first. Then everyone sees the final ledger and settle-up. No one can add chips or sit down after this.</p>
      <p className="t-editstack__fine">
        <Icon name="download" size={14} /> You can download the CSV any time from the ledger.
      </p>
    </div>
  );
  const phone = frame === "phone";
  const footer = (
    <>
      <Button variant={phone ? "secondary" : "ghost"} size={phone ? "l" : "default"} onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="danger" icon="power" size={phone ? "l" : "default"} onClick={onEnd}>
        End session
      </Button>
    </>
  );
  return phone ? (
    <Sheet title="End session?" variant="dialog" alert top={360} onClose={onCancel} footer={footer}>
      {body}
    </Sheet>
  ) : (
    <Dialog title="End session?" variant="alert" width={440} onClose={onCancel} footer={footer}>
      {body}
    </Dialog>
  );
}
