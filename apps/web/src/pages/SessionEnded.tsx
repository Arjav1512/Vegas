// Session ended (docs/design-system/screens/E7SessionEnded.md): final standings with nets; settle-up with the shared
// Mark paid (NEW), Copy summary (NEW) and CSV; shuffle verification (ships later with the provably fair shuffle, so it
// is shown disabled); and "New table, same settings" (NEW). Desktop: two cards side by side; phone: tabs
// (Standings / Settle up / Verify) with CSV and New table at the bottom.
import type { LedgerView, TableView } from "@vegas/protocol";
import { useState } from "react";
import { useKeepSession, type LinkSend } from "../account/KeepSession";
import { biggestPot, csvFileName, formatDuration, ledgerCsv, sessionEnd, sessionStart, settleSummary } from "../game/ledger";
import { copyText } from "../lib/clipboard";
import { navigate } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { Button, Segmented } from "../ui/controls";
import { LedgerTable, SettleRow } from "../ui/content";
import { Icon } from "../ui/Icon";
import { saveNewTableSeed } from "./CreateTable";
import { EntryHeader } from "./EntryHeader";
import "./entry.css";

type Send = ((msg: { type: "MARK_PAID"; from: string; to: string; amount: number; paid: boolean }) => Promise<unknown>) & LinkSend;
type Tab = "standings" | "settle" | "verify";

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SessionEnded({ view, ledger, send, initialTab }: { view: TableView; ledger: LedgerView | null; send: Send; initialTab?: Tab | undefined }) {
  const narrow = useNarrow();
  const [tab, setTab] = useState<Tab>(initialTab ?? "standings");
  const [copied, setCopied] = useState(false);
  const [kept, setKept] = useState<{ ok: boolean; message: string } | null>(null);
  const keepSession = useKeepSession({ tableName: view.name, send, phone: narrow, onResult: (r) => setKept(r.ok ? { ok: true, message: "Saved to your account." } : { ok: false, message: r.message }) });
  const you = view.you.alias;
  const start = sessionStart(ledger);
  const end = sessionEnd(ledger);
  const transfers = ledger?.settlement ?? ledger?.preview ?? null;
  const csv = () => ledger && download(csvFileName(view.name, new Date()), ledgerCsv(ledger, view.name));
  const again = () => {
    saveNewTableSeed(view);
    navigate("/new");
  };
  const stats = [
    { label: "Duration", value: start !== null && end !== null ? formatDuration(end - start) : "—" },
    { label: "Hands", value: ledger ? String(ledger.hands) : "—" },
    { label: "Players", value: ledger ? String(ledger.rows.length) : "—" },
    { label: "Biggest pot", value: ledger ? String(biggestPot(ledger)) : "—" },
  ];
  const rows = ledger ? [...ledger.rows].sort((a, b) => b.net - a.net) : [];
  const standings = (
    <LedgerTable
      standings
      caption="Final standings"
      rows={rows.map((r) => ({ key: r.alias, name: r.nickname, label: r.alias === you ? "You" : r.nickname, buyIn: r.buyIn + r.rebuys.amount + r.adjustments, stack: r.stack + r.cashOut, net: r.net }))}
    />
  );
  const settle = !transfers ? (
    <p className="t-ended__note">Settle up is ready once the session jackpot has paid out or gone back to the players.</p>
  ) : transfers.length === 0 ? (
    <p className="t-ended__note">Everyone is square. Nothing to settle.</p>
  ) : (
    <ul className="t-ended__settle" aria-label="Settle up">
      {transfers.map((t) => (
        <SettleRow
          key={`${t.from}>${t.to}>${t.amount}`}
          from={t.from === you ? "You" : t.fromNickname}
          to={t.to === you ? "you" : t.toNickname}
          amount={t.amount}
          paid={t.paid}
          onMarkPaid={view.you.canManage || t.from === you || t.to === you ? () => void send({ type: "MARK_PAID", from: t.from, to: t.to, amount: t.amount, paid: !t.paid }) : undefined}
        />
      ))}
    </ul>
  );
  const lead = transfers && transfers.length > 0 ? `${transfers.length} payment${transfers.length === 1 ? "" : "s"} square${transfers.length === 1 ? "s" : ""} everyone up. Play money, so settle however your group does.` : null;
  const copy = (
    <Button icon={copied ? "check" : "copy"} block disabled={!ledger || !transfers} onClick={() => ledger && transfers && void copyText(settleSummary(view.name, transfers, true)).then(setCopied)}>
      {copied ? "Copied" : "Copy summary"}
    </Button>
  );
  // Verify a hand ships with the provably fair shuffle (NEW-FUNCTIONALITY.md): shown disabled until then.
  // SPEC-GAP: the design's line ("Shuffles are now verifiable. Seeds … are revealed") is not true yet, so the bar says
  // that verification comes later.
  const verify = (
    <div className="t-ended__verify">
      <Icon name="shield" size={18} />
      <p>
        <strong>Shuffle verification comes later.</strong> When it ships, the seeds for all {ledger?.hands ?? 0} hands are revealed to this session&apos;s players only.
      </p>
      <Button size="m" disabled title="Ships with the provably fair shuffle">
        Verify a hand
      </Button>
    </div>
  );
  // E7's guest line: where sign-in is set up, "Sign in to keep this session in your history" (A1, then A4). The result
  // replaces the line itself (this page has no toast slot): "Saved to your account." or the refusal.
  const guest = view.you.account && !kept ? null : (
    <p className="t-ended__guest" role={kept ? "status" : undefined}>
      {kept ? (
        kept.message
      ) : keepSession.start ? (
        <>
          You played as a guest.{" "}
          <button type="button" className="c-link" onClick={keepSession.start}>
            Sign in
          </button>{" "}
          to keep this session in your history.
        </>
      ) : (
        "You played as a guest."
      )}
    </p>
  );

  return (
    <div className="t-entry">
      <EntryHeader />
      <main className="t-ended">
        <div className="t-ended__head">
          <div>
            <p className="t-ended__over">Session ended{end !== null ? ` · ${hhmm(end)}` : ""}</p>
            <h1 className="t-ended__title">{view.name} is over</h1>
          </div>
          <dl className="t-ended__stats">
            {stats.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd className="num">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {narrow ? (
          <>
            <Segmented
              label="Results"
              tabs
              className="t-ended__tabs"
              value={tab}
              onChange={(v) => setTab(v as Tab)}
              options={[
                { value: "standings", label: "Standings" },
                { value: "settle", label: "Settle up" },
                { value: "verify", label: "Verify" },
              ]}
            />
            <div className="t-ended__tab">
              {tab === "standings" && standings}
              {tab === "settle" && (
                <>
                  {lead && <p className="t-ended__lead">{lead}</p>}
                  {settle}
                  <div className="t-ended__pair">{copy}</div>
                </>
              )}
              {tab === "verify" && (
                <>
                  {verify}
                  {guest}
                </>
              )}
            </div>
            <div className="t-ended__sticky">
              <Button icon="download" size="l" disabled={!ledger} onClick={csv}>
                CSV
              </Button>
              <Button variant="primary" size="l" onClick={again}>
                New table
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="t-ended__cards">
              <section className="t-ended__card" aria-labelledby="ended-standings">
                <h2 id="ended-standings" className="t-ended__card-title">
                  Final standings
                </h2>
                {standings}
              </section>
              <section className="t-ended__card" aria-labelledby="ended-settle">
                <h2 id="ended-settle" className="t-ended__card-title">
                  Settle up
                </h2>
                {lead && <p className="t-ended__lead">{lead}</p>}
                {settle}
                <div className="t-ended__pair">
                  {copy}
                  <Button icon="download" block disabled={!ledger} onClick={csv}>
                    Download CSV
                  </Button>
                </div>
              </section>
            </div>
            {verify}
            <div className="t-ended__foot">
              {guest}
              <Button variant="primary" size="l" onClick={again}>
                New table, same settings
              </Button>
            </div>
          </>
        )}
      </main>
      {keepSession.dialog}
    </div>
  );
}
