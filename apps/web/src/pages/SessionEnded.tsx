// Session ended (docs/design-system/screens/E7SessionEnded.md): final standings with nets; settle-up with payments,
// whole or partial (P4: Record payment, the payments behind each row, reversals), Copy summary (NEW) and CSV; shuffle verification (not built yet, so it
// works where the table used the verifiable shuffle); and "New table, same settings" (NEW). Desktop: two cards side by side; phone: tabs
// (Standings / Settle up / Verify) with a two-row bar at the bottom: Copy summary | Download CSV, then New table, same settings.
import type { FairnessReveal, LedgerView, TableView } from "@vegas/protocol";
import { useEffect, useState } from "react";
import type { HandResult } from "../lib/fairness";
import { loadRounds, playerSeedsLine } from "../lib/fairnessSeeds";
import { loadRecords } from "../lib/fairnessRecords";
import { type VerdictInput, VerifyShuffleDialog, verdictOf } from "../table/VerifyShuffle";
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

/** Verifiable shuffle: ask for the session's reveal (it arrives as the socket's `reveal`). */
type RevealSend = (msg: { type: "FAIRNESS_REVEAL" }, opts?: { quiet?: boolean }) => Promise<unknown>;
type Send = PaymentSend & LinkSend & RevealSend;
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
/** `verifiable`: the dev screens draw the verifiable bar without a server. `reveal`: the socket's shuffle reveal. */
export function SessionEnded({ view, ledger, send, initialTab, now, verifiable, reveal }: { view: TableView; ledger: LedgerView | null; send: Send; initialTab?: Tab | undefined; now?: number | undefined; verifiable?: boolean | undefined; reveal?: FairnessReveal | null }) {
  const narrow = useNarrow();
  // Verifiable shuffle (V6–V9, approved 2026-12-15): Verify a hand asks for the reveal, checks every hand this browser
  // recorded, and opens E8 on the hand with the gravest verdict, or else the last one it was dealt into.
  const canVerify = verifiable === true || view.shuffleVerifiable === true;
  const [checking, setChecking] = useState<"idle" | "busy" | "none">("idle");
  const [shown, setShown] = useState<{ result: HandResult; of: number; session: VerdictInput["session"] } | null>(null);
  const startVerify = () => {
    setChecking("busy");
    if (!reveal) void send({ type: "FAIRNESS_REVEAL" }, { quiet: true }).then((r) => (r as { type?: string } | undefined)?.type === "REJECT" && setChecking("none"));
  };
  useEffect(() => {
    if (checking !== "busy" || !reveal) return;
    let gone = false;
    void import("../lib/fairness").then(async ({ hasWarning, verifyReveal }) => {
      const results = await verifyReveal(reveal, loadRecords(view.tableId), loadRounds(view.tableId));
      if (gone) return;
      const last = [...results].reverse();
      const pick = last.find((r) => r.outcome === "mismatch") ?? last.find((r) => r.mineUnused) ?? last.find(hasWarning) ?? last[0];
      if (!pick) return setChecking("none");
      setShown({ result: pick, of: reveal.hands.length, session: { hands: results.length, warned: results.filter(hasWarning).length, mineUnused: results.filter((r) => r.mineUnused).length } });
      setChecking("idle");
    });
    return () => {
      gone = true;
    };
  }, [checking, reveal, view.tableId]);
  const proof = async () => {
    if (!reveal) return;
    const { proofOf } = await import("../lib/fairness");
    const file = new Blob([JSON.stringify(await proofOf(reveal, loadRecords(view.tableId), loadRounds(view.tableId)), null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = `vegas-shuffle-proof-${view.tableId}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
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
  // Where the table didn't use the verifiable shuffle (FAIRNESS off), Verify a hand stays disabled and the bar says how
  // these hands were shuffled (owner, 2026-12-09). With it on, the design's bar and Verify a hand (V6, 2026-12-15).
  const verify = (
    <div className="t-ended__verify">
      <Icon name="shield" size={18} />
      {canVerify && checking === "none" ? (
        <p>
          <strong>Nothing to verify in this browser.</strong> It keeps the hands it was dealt into; this one wasn&apos;t dealt in here, or its storage was cleared.
        </p>
      ) : canVerify ? (
        <p>
          <strong>Shuffles are verifiable.</strong> Each of these {ledger?.hands ?? 0} decks was locked before the deal; the seeds are revealed now, to this session&apos;s players.
        </p>
      ) : (
        <p>
          <strong>Shuffle verification comes later.</strong> These {ledger?.hands ?? 0} hands were shuffled by the server&apos;s secure random generator.
        </p>
      )}
      <Button size="m" disabled={!canVerify || checking === "none"} loading={checking === "busy"} title={canVerify ? undefined : "Coming later"} onClick={startVerify}>
        Verify a hand
      </Button>
      {shown && (
        <VerifyShuffleDialog
          phone={narrow}
          hand={shown.result.hand}
          of={shown.of}
          verdict={verdictOf({ ...shown.result, session: shown.session })}
          serverCommit={shown.result.serverCommit}
          serverSeed={shown.result.serverSeed}
          playerSeeds={playerSeedsLine(shown.result)}
          deck={shown.result.deck}
          dealt={shown.result.dealt}
          burns={shown.result.burns}
          onProof={() => void proof()}
          onClose={() => setShown(null)}
        />
      )}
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
