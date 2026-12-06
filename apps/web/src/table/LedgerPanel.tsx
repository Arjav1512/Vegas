// Session ledger (docs/design-system/screens/P7Ledger.md, P8LedgerTimeline.md, P9SettleUp.md): Players (tiles, the
// balanced check, buy-in / stack / net), Timeline with filters (NEW), and Settle up: the fewest payments, shared
// "Mark paid" (NEW) and "Copy summary" (NEW). Live for everyone; final once the session ends. Drawer on desktop,
// sheet on the phone.
import type { LedgerView, TableView } from "@vegas/protocol";
import { useState } from "react";
import type { Frame } from "../game/seating";
import { csvFileName, formatDuration, inFilter, ledgerCsv, sessionStart, settleSummary, timelineLine, type TimelineFilter } from "../game/ledger";
import { copyText } from "../lib/clipboard";
import { Button, Chip, Spinner } from "../ui/controls";
import { BalancedLine, EmptyState, LedgerTable, SettleRow, StatTiles, TimelineRow } from "../ui/content";
import { Drawer, Sheet } from "../ui/panels";
import type { useTableSocket } from "./useTableSocket";

type Send = ReturnType<typeof useTableSocket>["send"];
export type LedgerTab = "players" | "timeline" | "settle";

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export function LedgerPanel({ ledger, view, send, frame, onClose, initialTab, now }: { ledger: LedgerView | null; view: TableView; send: Send; frame: Frame; onClose: () => void; initialTab?: LedgerTab | undefined; now?: number | undefined }) {
  const [tab, setTab] = useState<LedgerTab>(initialTab ?? (ledger?.final ? "settle" : "players"));
  const [filter, setFilter] = useState<TimelineFilter>("all");
  const [copied, setCopied] = useState(false);
  const you = view.you.alias;
  const transfers = ledger?.settlement ?? ledger?.preview ?? [];
  const exportCsv = (
    <Button icon="download" size="l" block disabled={!ledger} onClick={() => ledger && download(csvFileName(view.name, new Date()), ledgerCsv(ledger, view.name))}>
      {frame === "phone" && tab === "players" ? "CSV" : "Download CSV"}
    </Button>
  );
  const footer =
    tab === "players" ? (
      <>
        {exportCsv}
        <Button variant="primary" size="l" block onClick={() => setTab("settle")}>
          Settle up
        </Button>
      </>
    ) : tab === "timeline" ? (
      exportCsv
    ) : (
      <>
        <Button
          icon={copied ? "check" : "copy"}
          size="l"
          block
          disabled={!ledger}
          onClick={() => ledger && void copyText(settleSummary(view.name, transfers, ledger.final)).then(setCopied)}
        >
          {copied ? "Copied" : "Copy summary"}
        </Button>
        {exportCsv}
      </>
    );
  const props = {
    title: ledger?.final ? "Final ledger" : "Ledger",
    // "Friday Night · 2h 14m": the length from the ledger's SESSION_STARTED row.
    sub: now !== undefined && sessionStart(ledger) !== null ? `${view.name} · ${formatDuration(now - sessionStart(ledger)!)}` : view.name,
    onClose,
    tabs: {
      options: [
        { value: "players", label: "Players" },
        { value: "timeline", label: "Timeline" },
        { value: "settle", label: "Settle up" },
      ],
      value: tab,
      onChange: (v: string) => setTab(v as LedgerTab),
    },
    footer,
    className: "t-ledger",
  };
  const body = !ledger ? (
    <p className="t-loading" role="status">
      <Spinner size={20} />
      Loading the ledger…
    </p>
  ) : tab === "players" ? <Players ledger={ledger} you={you} /> : tab === "timeline" ? <Timeline ledger={ledger} you={you} filter={filter} onFilter={setFilter} /> : <Settle ledger={ledger} view={view} send={send} />;
  return frame === "phone" ? <Sheet {...props}>{body}</Sheet> : <Drawer {...props}>{body}</Drawer>;
}

function Players({ ledger, you }: { ledger: LedgerView; you: string }) {
  const t = ledger.totals;
  const rows = [...ledger.rows].sort((a, b) => Number(b.alias === you) - Number(a.alias === you) || b.net - a.net);
  return (
    <div className="t-ledger__body">
      <StatTiles
        tiles={[
          { label: "Buy-ins", value: (t.buyIn + t.rebuys + t.adjustments).toLocaleString("en-US") },
          { label: "On table", value: t.stack.toLocaleString("en-US") },
          { label: "Hands", value: ledger.hands.toLocaleString("en-US") },
        ]}
      />
      {t.net === 0 ? <BalancedLine>Balanced. Net adds up to 0.</BalancedLine> : <p className="t-ledger__warn">Not balanced yet: net {t.net}.</p>}
      {rows.length === 0 ? (
        <EmptyState icon="user" title="Nobody has sat down yet" body="Buy-ins, stacks and nets appear here once players take a seat." />
      ) : (
        <LedgerTable
          caption="Ledger by player"
          rows={rows.map((r) => ({ key: r.alias, name: r.nickname, label: r.alias === you ? "You" : r.nickname, buyIn: r.buyIn + r.rebuys.amount + r.adjustments, stack: r.stack + r.cashOut, net: r.net }))}
        />
      )}
      {/* SPEC-GAP: the session jackpot is not drawn in P7: a line under the table while it holds chips. */}
      {ledger.jackpot && ledger.jackpot.balance > 0 && <p className="t-settings__note">Session jackpot holds {ledger.jackpot.balance.toLocaleString("en-US")} for players.</p>}
      <span className="sr-only" data-testid="ledger-total-net">
        {t.net === 0 ? "0" : String(t.net)}
      </span>
    </div>
  );
}

const FILTERS: { value: TimelineFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "chips", label: "Chips" },
  { value: "hands", label: "Hands" },
  { value: "seats", label: "Seats" },
];

function Timeline({ ledger, you, filter, onFilter }: { ledger: LedgerView; you: string; filter: TimelineFilter; onFilter: (f: TimelineFilter) => void }) {
  const list = [...ledger.timeline].reverse().filter((e) => inFilter(e, filter));
  return (
    <div className="t-ledger__body">
      <div className="t-settings__chips" role="radiogroup" aria-label="Show">
        {FILTERS.map((f) => (
          <Chip key={f.value} kind="radio" on={filter === f.value} onClick={() => onFilter(f.value)}>
            {f.label}
          </Chip>
        ))}
      </div>
      {list.length === 0 ? (
        <EmptyState icon="clock" title="Nothing here yet" body="Buy-ins, prizes and level changes are listed here as the session goes." />
      ) : (
        <ol className="t-ledger__timeline" aria-label="Timeline">
          {list.map((e, i) => {
            const l = timelineLine(e, you);
            return <TimelineRow key={`${e.at}-${i}`} time={hhmm(e.at)} icon={l.icon} text={l.text} amount={l.amount} />;
          })}
        </ol>
      )}
    </div>
  );
}

function Settle({ ledger, view, send }: { ledger: LedgerView; view: TableView; send: Send }) {
  const list = ledger.settlement ?? ledger.preview;
  const you = view.you.alias;
  if (!list) return <p className="t-settings__note">Settle up is ready once the session jackpot has paid out or gone back to the players.</p>;
  if (list.length === 0) return <EmptyState icon="check" title="Everyone is square" body="Nothing to settle." />;
  const paid = list.filter((t) => t.paid).length;
  return (
    <div className="t-ledger__body">
      <p className="t-ledger__lead">
        {list.length} payment{list.length === 1 ? "" : "s"} square{list.length === 1 ? "s" : ""} everyone up. Play money, so settle however your group does.
      </p>
      <p className="t-ledger__count">
        <span className="num">
          {paid} of {list.length}
        </span>{" "}
        marked paid
      </p>
      <ul className="t-ledger__settle" aria-label="Settle up">
        {list.map((t) => {
          const can = view.you.canManage || t.from === you || t.to === you;
          return (
            <SettleRow
              key={`${t.from}>${t.to}>${t.amount}`}
              from={t.from === you ? "You" : t.fromNickname}
              to={t.to === you ? "you" : t.toNickname}
              amount={t.amount}
              paid={t.paid}
              onMarkPaid={can ? () => void send({ type: "MARK_PAID", from: t.from, to: t.to, amount: t.amount, paid: !t.paid }) : undefined}
            />
          );
        })}
      </ul>
    </div>
  );
}
