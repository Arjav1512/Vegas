// Session ended (docs/design-system/screens/E7SessionEnded.md): final standings with nets; settle-up with payments,
// whole or partial (P4: Record payment, the payments behind each row, reversals), Copy summary (NEW) and CSV; shuffle verification (not built yet, so it
// is shown disabled); and "New table, same settings" (NEW). Desktop: two cards side by side; phone: tabs
// (Standings / Settle up / Verify) with a two-row bar at the bottom: Copy summary | Download CSV, then New table, same settings.
import type { LedgerView, TableView } from "@vegas/protocol";
import { useState } from "react";
import { useKeepSession, type LinkSend } from "../account/KeepSession";
import { biggestPot, csvFileName, formatDuration, ledgerCsv, sessionEnd, sessionStart, settleSummary } from "../game/ledger";
import { copyText } from "../lib/clipboard";
import { navigate } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { Button, Segmented } from "../ui/controls";
import { LedgerTable } from "../ui/content";
import { SessionSettle, type PaymentSend } from "../ledger/SessionSettle";
import { Icon } from "../ui/Icon";
import { saveNewTableSeed } from "./CreateTable";
import { EntryHeader } from "./EntryHeader";
import "./entry.css";

type Send = PaymentSend & LinkSend;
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

/** `verifiable` (review frames, verifiable shuffle): the design's bar, with Verify a hand enabled. */
export function SessionEnded({ view, ledger, send, initialTab, now, verifiable }: { view: TableView; ledger: LedgerView | null; send: Send; initialTab?: Tab | undefined; now?: number | undefined; verifiable?: boolean | undefined }) {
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
  const settle = ledger ? <SessionSettle ledger={ledger} view={view} send={send} phone={narrow} page {...(now !== undefined ? { now } : {})} /> : null;
  const copy = (
    <Button icon={copied ? "check" : "copy"} block disabled={!ledger || !transfers} onClick={() => ledger && transfers && void copyText(settleSummary(view.name, transfers, true)).then(setCopied)}>
      {copied ? "Copied" : "Copy summary"}
    </Button>
  );
  const downloadCsv = (
    <Button icon="download" block disabled={!ledger} onClick={csv}>
      Download CSV
    </Button>
  );
  // Shuffle verification isn't built (NEW-FUNCTIONALITY.md): Verify a hand is shown disabled, and the bar says how
  // these hands were shuffled (owner, 2026-12-09).
  // SPEC-GAP: the design's line ("Shuffles are now verifiable. Seeds … are revealed") is not true yet, so the bar says
  // that verification comes later.
  const verify = (
    <div className="t-ended__verify">
      <Icon name="shield" size={18} />
      {verifiable ? (
        <p>
          <strong>Shuffles are verifiable.</strong> Each of these {ledger?.hands ?? 0} decks was locked before the deal; the seeds are revealed now, to this session&apos;s players.
        </p>
      ) : (
        <p>
          <strong>Shuffle verification comes later.</strong> These {ledger?.hands ?? 0} hands were shuffled by the server&apos;s secure random generator.
        </p>
      )}
      <Button size="m" disabled={!verifiable} title={verifiable ? undefined : "Coming later"}>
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
                  {settle}
                </>
              )}
              {tab === "verify" && (
                <>
                  {verify}
                  {guest}
                </>
              )}
            </div>
            {/* The same labels as desktop (Taste findings 13, 15, 16). They don't fit side by side at 390, so two rows:
                Copy summary | Download CSV, then the primary (owner's choice B, 2026-12-07). The same on every tab. */}
            <div className="t-ended__sticky">
              <div className="t-ended__pair">
                {copy}
                {downloadCsv}
              </div>
              <Button variant="primary" size="l" block onClick={again}>
                New table, same settings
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
                {settle}
                <div className="t-ended__pair">
                  {copy}
                  {downloadCsv}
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
