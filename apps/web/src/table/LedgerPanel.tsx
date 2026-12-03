import type { LedgerView } from "@vegas/protocol";
import { useState } from "react";
import { formatChips } from "../lib/amount";
import { csvFileName, describeEvent, formatNet, ledgerCsv } from "../game/ledger";
import { Sheet } from "./Sheet";

type Tab = "players" | "timeline" | "settle";

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const netClass = (n: number) => (n > 0 ? "net up" : n < 0 ? "net down" : "net");

/** Session ledger (PRD LEDG-001…004): live for everyone; after the session ends, final with the settlement. */
export function LedgerPanel({ ledger, tableName, onClose }: { ledger: LedgerView | null; tableName: string; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(ledger?.final ? "settle" : "players");
  const tabs: { id: Tab; label: string }[] = [
    { id: "players", label: "Players" },
    { id: "timeline", label: "Timeline" },
    ...(ledger?.final ? [{ id: "settle" as const, label: "Settle up" }] : []),
  ];
  return (
    <Sheet
      title={ledger?.final ? "Final ledger" : "Ledger"}
      onClose={onClose}
      tabs={tabs}
      tab={tab}
      onTab={setTab}
      wide
      footer={
        <>
          <span className="hint">{ledger?.final ? "The session has ended. Play chips only: settle up outside the app." : "Live. Stacks as of the end of the last hand."}</span>
          <button className="btn btn-secondary" disabled={!ledger} onClick={() => ledger && download(csvFileName(tableName, new Date()), ledgerCsv(ledger, tableName))}>
            Download CSV
          </button>
        </>
      }
    >
      {!ledger ? (
        <p className="hint">Loading…</p>
      ) : tab === "players" ? (
        <PlayersTable ledger={ledger} />
      ) : tab === "timeline" ? (
        <Timeline ledger={ledger} />
      ) : (
        <Settlement ledger={ledger} />
      )}
    </Sheet>
  );
}

function PlayersTable({ ledger }: { ledger: LedgerView }) {
  if (ledger.rows.length === 0) return <p className="hint">Nobody has sat down yet.</p>;
  const t = ledger.totals;
  return (
    <div className="table-scroll">
      <table className="ledger-table" aria-label="Ledger by player">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Buy-in</th>
            <th scope="col">Rebuys</th>
            <th scope="col">Adjusted</th>
            <th scope="col">Cash-out</th>
            <th scope="col">Stack</th>
            <th scope="col">Net</th>
          </tr>
        </thead>
        <tbody>
          {ledger.rows.map((r) => (
            <tr key={r.alias}>
              <th scope="row">
                {r.nickname}
                {r.seat === null && <span className="tag">left</span>}
              </th>
              <td>{formatChips(r.buyIn)}</td>
              <td>{r.rebuys.count === 0 ? "—" : `${r.rebuys.count} · ${formatChips(r.rebuys.amount)}`}</td>
              <td>{r.adjustments === 0 ? "—" : formatNet(r.adjustments)}</td>
              <td>{formatChips(r.cashOut)}</td>
              <td>{formatChips(r.stack)}</td>
              <td className={netClass(r.net)}>{formatNet(r.net)}</td>
            </tr>
          ))}
          {ledger.jackpot && (
            <tr className="jackpot-row">
              <th scope="row">Session jackpot</th>
              <td colSpan={4} className="hint">
                Held for players: {formatChips(ledger.jackpot.dropped)} in, {formatChips(ledger.jackpot.paid + ledger.jackpot.returned)} out
              </td>
              <td>{formatChips(ledger.jackpot.balance)}</td>
              <td>{formatNet(ledger.jackpot.balance)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td>{formatChips(t.buyIn)}</td>
            <td>{formatChips(t.rebuys)}</td>
            <td>{t.adjustments === 0 ? "—" : formatNet(t.adjustments)}</td>
            <td>{formatChips(t.cashOut)}</td>
            <td>{formatChips(t.stack)}</td>
            <td className="net" data-testid="ledger-total-net">
              {formatNet(t.net)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Timeline({ ledger }: { ledger: LedgerView }) {
  if (ledger.timeline.length === 0) return <p className="hint">No chips have moved yet.</p>;
  return (
    <ol className="timeline" aria-label="Money timeline">
      {[...ledger.timeline].reverse().map((e, i) => (
        <li key={`${e.at}-${i}`}>
          <span className="when">
            {time(e.at)}
            {e.handNumber > 0 && <span className="hint"> · hand {e.handNumber}</span>}
          </span>
          <span>{describeEvent(e)}</span>
        </li>
      ))}
    </ol>
  );
}

function Settlement({ ledger }: { ledger: LedgerView }) {
  const s = ledger.settlement ?? [];
  if (s.length === 0) return <p>Everyone is square. Nothing to settle.</p>;
  return (
    <div className="settlement">
      <p className="hint">The fewest transfers that square everyone up ({s.length}).</p>
      <ul aria-label="Settlement">
        {s.map((x, i) => (
          <li key={i}>
            <strong>{x.fromNickname}</strong> pays <strong>{x.toNickname}</strong> <span className="amount">{formatChips(x.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
