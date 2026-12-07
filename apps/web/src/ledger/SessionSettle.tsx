// A session's settle-up (P9 drawer and E7 results page; P4). While the session runs: a read-only preview. Once it has
// ended: the fixed list, "Record payment" on rows you may act on (L3), the payments behind each row (L4) and
// reversals (L5); other rows show only their status. Chips only (LEDG-004, INV-12).
import type { ClientMessage, LedgerView, ServerMessage, TableView } from "@vegas/protocol";
import { useMemo, useState } from "react";
import { EmptyState, SettleRow } from "../ui/content";
import { PLAY_MONEY, recordedLine, reversedLine, useSettleDialogs, type SettleActions } from "./PaymentDialogs";
import { fromTransfer, statusOf, subLine, type SettleItem } from "./settle";
import "./ledger.css";

type Reply = Extract<ServerMessage, { type: "ACK" | "REJECT" }>;
type Payment = Extract<ClientMessage, { type: "RECORD_PAYMENT" | "REVERSE_PAYMENT" }>;
type PaymentIntent = Payment extends infer M ? (M extends Payment ? Omit<M, "intentId"> : never) : never;
/** The table's send (useTableSocket), quiet: the dialog shows a refusal itself. */
export type PaymentSend = (msg: PaymentIntent, opts?: { quiet?: boolean }) => Promise<unknown>;

export function tableSettleActions(send: PaymentSend): SettleActions {
  const run = async (msg: PaymentIntent) => {
    const r = (await send(msg, { quiet: true })) as Reply | undefined;
    if (!r || r.type === "ACK") return null;
    return r.code === "INTERNAL" ? "Reconnecting… try again in a moment." : r.message;
  };
  return { record: (settlementId, amount) => run({ type: "RECORD_PAYMENT", settlementId, amount }), reverse: (paymentId) => run({ type: "REVERSE_PAYMENT", paymentId }) };
}

export function SessionSettle({
  ledger,
  view,
  send,
  phone,
  page,
  now,
  onRecorded,
}: {
  ledger: LedgerView;
  view: TableView;
  send: PaymentSend;
  phone: boolean;
  /** E7 (the results page) rather than the P9 drawer: divided rows, and a status line instead of a toast. */
  page?: boolean;
  /** For the 30-day check of the host's and co-hosts' rights (fixtures pin it). */
  now?: number;
  /** At the table: E3's toast ("Payment recorded"). Without it, a status line under the list. */
  onRecorded?: (text: string) => void;
}) {
  const you = view.you.alias;
  const [status, setStatus] = useState<string | null>(null);
  const final = ledger.final && ledger.settlement !== null;
  const list = ledger.settlement ?? ledger.preview;
  const at = now ?? Date.now();
  const items = useMemo(() => (final ? (ledger.settlement ?? []).flatMap((t) => fromTransfer(t, you, view.you.canManage, ledger.endedAt ?? null, at) ?? []) : []), [final, ledger, you, view.you.canManage, at]);
  const actions = useMemo(() => tableSettleActions(send), [send]);
  const report = (text: string) => (onRecorded ? onRecorded(text) : setStatus(text));
  const dialogs = useSettleDialogs({
    items,
    phone,
    you,
    actions,
    onRecorded: (i, amount) => report(onRecorded ? "Payment recorded" : recordedLine(i, amount)),
    onReversed: (i, amount) => report(onRecorded ? "Payment reversed" : reversedLine(i, amount)),
  });
  const ul = page ? "t-ended__settle" : "t-ledger__settle";
  const lead = page ? "t-ended__lead" : "t-ledger__lead";
  if (!list) return <p className={page ? "t-ended__note" : "t-settings__note"}>Settle up is ready once the session jackpot has paid out or gone back to the players.</p>;
  if (list.length === 0) return page ? <p className="t-ended__note">Everyone is square. Nothing to settle.</p> : <EmptyState icon="check" title="Everyone is square" body="Nothing to settle." />;
  const label = (alias: string, nickname: string, you: string, self: string) => (alias === you ? self : nickname);
  // While the session runs: the preview, with nothing to act on (payments only after the end, owner 2026-12-07).
  if (!ledger.final)
    return (
      <>
        <p className={lead}>Preview from the stacks so far. It changes until the session ends; payments are recorded after that. {PLAY_MONEY}</p>
        <ul className={ul} aria-label="Settle up preview">
          {list.map((t) => (
            <SettleRow key={`${t.from}>${t.to}>${t.amount}`} from={label(t.from, t.fromNickname, you, "You")} to={label(t.to, t.toNickname, you, "you")} amount={t.amount} />
          ))}
        </ul>
      </>
    );
  const legacy = items.length === 0; // ended before P4: the old paid marks, read-only
  const paid = legacy ? list.filter((t) => t.paid).length : items.filter((i) => statusOf(i) === "paid").length;
  const partly = legacy ? 0 : items.filter((i) => statusOf(i) === "partly").length;
  const n = list.length;
  return (
    <>
      <p className={lead}>
        {n} payment{n === 1 ? "" : "s"} square{n === 1 ? "s" : ""} everyone up. {PLAY_MONEY}
      </p>
      {/* "2 of 8 paid · 2 partly paid", all in Geist as in the mockup (owner, 2026-12-07): no mono mixed into the words. */}
      <p className={page ? "t-ended__lead" : "t-ledger__count"}>
        {paid} of {n} paid{partly ? ` · ${partly} partly paid` : ""}
      </p>
      <ul className={ul} aria-label="Settle up">
        {legacy
          ? list.map((t) => <SettleRow key={`${t.from}>${t.to}>${t.amount}`} from={label(t.from, t.fromNickname, you, "You")} to={label(t.to, t.toNickname, you, "you")} amount={t.amount} status={t.paid ? "paid" : "outstanding"} />)
          : items.map((i: SettleItem) => (
              <SettleRow key={i.id} from={i.from} to={i.to} amount={i.amount} sub={subLine(i)} status={statusOf(i)} onRecord={i.canRecord ? () => dialogs.openRecord(i.id) : undefined} onOpen={() => dialogs.openHistory(i.id)} />
            ))}
      </ul>
      {status && (
        <p className="t-life__status" role="status">
          {status}
        </p>
      )}
      {dialogs.dialog}
    </>
  );
}
