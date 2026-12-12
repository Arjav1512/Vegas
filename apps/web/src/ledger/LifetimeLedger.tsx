// L1 Lifetime ledger and L2 Settle up across sessions (docs/design-system/screens/L1LifetimeLedger.md,
// L2SettleUp.md; P4, LEDG-005). Signed-in accounts only. E7's layout: on desktop two cards, Sessions and Settle up; on
// phones a Segmented tab bar. Chips only: "Play money, so settle however your group does." (LEDG-004, INV-12).
import type { AccountLedger, LedgerSession } from "@vegas/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount } from "../account/auth";
import { requestSignIn } from "../account/SignInHost";
import { EntryHeader } from "../pages/EntryHeader";
import { ApiError, api } from "../lib/api";
import { navigate } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { Button, Segmented, SectionHeader, Spinner, signed } from "../ui/controls";
import { EmptyState, NetValue, SettleRow } from "../ui/content";
import { PLAY_MONEY, recordedLine, reversedLine, useSettleDialogs, type SettleActions, type SettleFixture } from "./PaymentDialogs";
import { fromAccount, shortDate, statusOf, subLine, type SettleItem } from "./settle";
import "../pages/entry.css";
import "./ledger.css";

type Tab = "sessions" | "settle";
const PAGE = 25;
const COMPLETED_SHOWN = 2;

/** The page at /ledger: asks for sign-in when signed out, then loads the account's ledger. */
export function LifetimeLedgerPage() {
  const account = useAccount();
  const [ledger, setLedger] = useState<AccountLedger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api.ledger().then(setLedger, (e: unknown) => setError(e instanceof ApiError ? (e.detail ?? e.message) : "Couldn't load your ledger. Try again."));
  }, []);
  useEffect(() => {
    if (account.ready && account.email) load();
    else setLedger(null);
  }, [account.ready, account.email, load]);
  useEffect(() => {
    if (account.ready && account.available && !account.email) requestSignIn();
  }, [account.ready, account.available, account.email]);
  const actions: SettleActions = useMemo(() => {
    const run = async (call: () => Promise<AccountLedger>) => {
      try {
        setLedger(await call());
        return null;
      } catch (e) {
        if (!(e instanceof ApiError)) return "Couldn't save that. Try again.";
        // A refusal usually means the ledger changed elsewhere (someone else recorded the same payment first): show
        // what is true now behind the dialog, which keeps the server's sentence.
        api.ledger().then(setLedger, () => undefined);
        return e.detail ?? e.message;
      }
    };
    return { record: (id, amount) => run(() => api.recordPayment(id, amount)), reverse: (id) => run(() => api.reversePayment(id)) };
  }, []);
  if (account.ready && !account.email) {
    return (
      <div className="t-entry">
        <EntryHeader />
        <main className="t-ended">
          <EmptyState page icon="ledger" title="Sign in to see your ledger" body="Your sessions and settle-up across sessions are kept for signed-in players.">
            {account.available && (
              <Button variant="primary" onClick={() => requestSignIn()}>
                Sign in
              </Button>
            )}
          </EmptyState>
        </main>
      </div>
    );
  }
  return <LifetimeLedger ledger={ledger} error={error} onRetry={load} actions={actions} />;
}

/** The page itself, from a loaded ledger (the dev fixtures render it directly). */
export function LifetimeLedger({ ledger, error, onRetry, actions, initialTab, email, fixture, menuOpen, needsPassword }: { ledger: AccountLedger | null; error?: string | null; onRetry?: () => void; actions: SettleActions; initialTab?: Tab; email?: string; fixture?: SettleFixture; menuOpen?: boolean; needsPassword?: boolean }) {
  const phone = useNarrow();
  const [tab, setTab] = useState<Tab>(initialTab ?? "sessions");
  const [status, setStatus] = useState<{ text: string } | null>(null);
  const items = useMemo(() => (ledger?.settlements ?? []).map(fromAccount), [ledger]);
  const dialogs = useSettleDialogs({
    items,
    phone,
    you: null,
    actions,
    onRecorded: (i, amount) => setStatus({ text: recordedLine(i, amount) }),
    onReversed: (i, amount) => setStatus({ text: reversedLine(i, amount) }),
    fixture,
  });
  const t = ledger?.totals;
  const stats = [
    { label: "Sessions", value: t ? String(t.sessions) : "—" },
    { label: "Lifetime net", value: t ? signed(t.net) : "—" },
    { label: "Owed to you", value: t ? String(t.owedToYou) : "—" },
    { label: "You owe", value: t ? String(t.youOwe) : "—" },
  ];
  const loading = error ? (
    <div className="t-life__status is-error" role="alert">
      {error}{" "}
      {onRetry && (
        <button type="button" className="c-link" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  ) : (
    <p className="t-loading" role="status">
      <Spinner size={20} />
      Loading your ledger…
    </p>
  );
  const sessions = ledger ? <Sessions sessions={ledger.sessions} /> : loading;
  const settle = ledger ? <SettleList items={items} onRecord={dialogs.openRecord} onOpen={dialogs.openHistory} /> : loading;
  const statusLine = status && (
    <p className="t-life__status" role="status">
      {status.text}
    </p>
  );
  const sessionsLead = "Every session you played signed in. The last 30 days open their full results.";
  const settleLead = `Payments from your sessions. ${PLAY_MONEY}`;
  return (
    <div className="t-entry">
      <EntryHeader {...(email ? { email } : {})} {...(menuOpen ? { menuOpen } : {})} {...(needsPassword ? { needsPassword } : {})} />
      <main className="t-ended">
        <div className="t-ended__head">
          <div>
            <p className="t-ended__over">Your ledger · chips only</p>
            <h1 className="t-ended__title">Lifetime ledger</h1>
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
        {phone ? (
          <>
            <Segmented
              label="Your ledger"
              tabs
              className="t-ended__tabs"
              value={tab}
              onChange={(v) => setTab(v as Tab)}
              options={[
                { value: "sessions", label: "Sessions" },
                { value: "settle", label: "Settle up" },
              ]}
            />
            <div className="t-ended__tab">
              {tab === "sessions" ? (
                <>
                  <p className="t-ended__lead">{sessionsLead}</p>
                  {sessions}
                </>
              ) : (
                <>
                  <p className="t-ended__lead">{settleLead}</p>
                  {settle}
                  {statusLine}
                </>
              )}
            </div>
          </>
        ) : (
          <div className="t-ended__cards">
            <section className="t-ended__card" aria-labelledby="life-sessions">
              <h2 id="life-sessions" className="t-ended__card-title">
                Sessions
              </h2>
              <p className="t-ended__lead">{sessionsLead}</p>
              {sessions}
            </section>
            <section className="t-ended__card" aria-labelledby="life-settle">
              <h2 id="life-settle" className="t-ended__card-title">
                Settle up
              </h2>
              <p className="t-ended__lead">{settleLead}</p>
              {settle}
              {statusLine}
            </section>
          </div>
        )}
      </main>
      {dialogs.dialog}
    </div>
  );
}

function Sessions({ sessions }: { sessions: readonly LedgerSession[] }) {
  const [shown, setShown] = useState(PAGE);
  if (sessions.length === 0) return <EmptyState icon="ledger" title="No sessions yet" body="Sessions you play signed in appear here." />;
  return (
    <>
      {/* SPEC-GAP (approved P4): P7's ledger table with a session in the first column; rows 60 high. */}
      <table className="c-ledger t-life__sessions">
        <caption className="sr-only">Your sessions</caption>
        <thead>
          <tr>
            <th scope="col">Session</th>
            <th scope="col">Buy-in</th>
            <th scope="col">Cash-out</th>
            <th scope="col">Net</th>
          </tr>
        </thead>
        <tbody>
          {sessions.slice(0, shown).map((s) => (
            <tr key={s.tableId}>
              <th scope="row">
                <span className="t-life__session">
                  {s.open ? (
                    <a
                      className="c-link"
                      href={`/t/${s.tableId}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/t/${s.tableId}`);
                      }}
                    >
                      {s.name}
                    </a>
                  ) : (
                    s.name
                  )}
                  <span className="c-row__sub">
                    {shortDate(s.endedAt)} · {s.game}
                  </span>
                </span>
              </th>
              <td className="num">{s.buyIn}</td>
              <td className="num">{s.cashOut}</td>
              <td>
                <NetValue value={s.net} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {sessions.length > shown && (
        <p className="t-life__more">
          <button type="button" className="c-link" onClick={() => setShown((n) => n + PAGE)}>
            Show more
          </button>
        </p>
      )}
    </>
  );
}

function SettleList({ items, onRecord, onOpen }: { items: readonly SettleItem[]; onRecord: (id: string) => void; onOpen: (id: string) => void }) {
  const [allCompleted, setAllCompleted] = useState(false);
  if (items.length === 0) return <EmptyState icon="check" title="Nothing to settle" body="Payments from your sessions appear here." />;
  const partly = items.filter((i) => statusOf(i) === "partly");
  const outstanding = items.filter((i) => statusOf(i) === "outstanding");
  const completed = items.filter((i) => statusOf(i) === "paid");
  const rows = (list: readonly SettleItem[]) => (
    <ul className="t-ended__settle">
      {list.map((i) => (
        <SettleRow key={i.id} from={i.from} to={i.to} amount={i.amount} sub={subLine(i)} status={statusOf(i)} onRecord={() => onRecord(i.id)} onOpen={() => onOpen(i.id)} />
      ))}
    </ul>
  );
  return (
    <>
      {partly.length > 0 && (
        <div className="t-life__section">
          <SectionHeader>Partly paid · {partly.length}</SectionHeader>
          {rows(partly)}
        </div>
      )}
      {outstanding.length > 0 && (
        <div className="t-life__section">
          <SectionHeader>Outstanding · {outstanding.length}</SectionHeader>
          {rows(outstanding)}
        </div>
      )}
      {completed.length > 0 && (
        <div className="t-life__section">
          <SectionHeader>Completed · {completed.length}</SectionHeader>
          {rows(allCompleted ? completed : completed.slice(0, COMPLETED_SHOWN))}
          {!allCompleted && completed.length > COMPLETED_SHOWN && (
            <p className="t-life__more">
              <button type="button" className="c-link" onClick={() => setAllCompleted(true)}>
                Show all {completed.length} completed
              </button>
            </p>
          )}
        </div>
      )}
    </>
  );
}
