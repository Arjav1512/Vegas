// L3 Record a payment, L4 Payments (history), L5 Reverse this payment? (docs/design-system/screens/L3RecordPayment.md,
// L4Payments.md, L5ReversePayment.md; P4). Dialogs on desktop, dialog Sheets on phones with the footer above the
// keyboard (as A1). Used by the ledger drawer (P9), the results page (E7) and the lifetime ledger (L2). Chips only.
import type { SettlementPayment } from "@vegas/protocol";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Button, Chip, Field } from "../ui/controls";
import { StatTiles } from "../ui/content";
import { Dialog, Sheet } from "../ui/panels";
import { amountProblem, dateTime, leftOf, owedPhrase, shortDate, statusOf, whoLine, type SettleItem } from "./settle";
import "./ledger.css";

export const PLAY_MONEY = "Play money, so settle however your group does.";

/** What a dialog asks for: resolves with null when done, or the reason it was refused. */
export interface SettleActions {
  record(settlementId: string, amount: number): Promise<string | null>;
  reverse(paymentId: string): Promise<string | null>;
}

function Tiles({ item }: { item: SettleItem }) {
  return (
    <StatTiles
      tiles={[
        { label: "Owed", value: String(item.amount) },
        { label: "Paid", value: String(item.paid) },
        { label: "Left", value: String(leftOf(item)) },
      ]}
    />
  );
}

function Who({ item }: { item: SettleItem }) {
  return (
    <p className="t-pay__who">
      <b>{item.from}</b> {item.youPay ? "pay" : "pays"} <b>{item.to}</b>
      {item.where ? ` · ${item.where}` : ""}
    </p>
  );
}

// ---------------------------------------------------------------- L3

export function RecordPayment({ item, phone, actions, onClose, onDone, initialText, keyboardInset }: { item: SettleItem; phone: boolean; actions: SettleActions; onClose: () => void; onDone: (amount: number) => void; initialText?: string | undefined; keyboardInset?: number | undefined }) {
  const id = useId();
  const fieldId = `${id}-chips`;
  const left = leftOf(item);
  const [text, setText] = useState(initialText ?? String(left));
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const problem = amountProblem(text, left);
  const error = refused ?? (problem || null);
  const valid = problem === null && refused === null;
  // After a refusal, or while the amount is wrong, the field keeps focus with its contents selected.
  useEffect(() => {
    if (!refused) return;
    const el = document.getElementById(fieldId) as HTMLInputElement | null;
    el?.focus();
    el?.select();
  }, [refused, fieldId]);
  const submit = async () => {
    if (!valid || busy) return;
    const amount = Number(text.trim());
    setBusy(true);
    const r = await actions.record(item.id, amount);
    setBusy(false);
    if (r) setRefused(r);
    else onDone(amount);
  };
  const body = (
    <form
      className="t-pay"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      id={`${id}-form`}
    >
      <Who item={item} />
      <Tiles item={item} />
      <Field
        id={fieldId}
        label="Chips paid"
        labelMeta={`Up to ${left}`}
        numeric
        suffix="chips"
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setRefused(null);
        }}
        onFocus={(e) => e.currentTarget.select()}
        disabled={busy}
        autoFocus
        {...(error ? { error } : {})}
      />
      <p className="t-pay__note">{PLAY_MONEY} Vegas only keeps track.</p>
    </form>
  );
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button variant="primary" type="submit" form={`${id}-form`} loading={busy} disabled={!valid}>
        Record
      </Button>
    </>
  );
  return phone ? (
    <Sheet title="Record a payment" variant="dialog" top={300} onClose={onClose} footer={footer} keyboardInset={keyboardInset}>
      {body}
    </Sheet>
  ) : (
    <Dialog title="Record a payment" onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}

// ---------------------------------------------------------------- L4

/** "Raj recorded a payment", "You reversed the payment of 40". */
function entryText(p: SettlementPayment, you: string | null, all: readonly SettlementPayment[]): string {
  const who = p.by === you ? "You" : p.byNickname;
  if (p.reverses === null) return `${who} recorded a payment`;
  const original = all.find((x) => x.id === p.reverses);
  return `${who} reversed the payment of ${original ? original.amount : -p.amount}`;
}

export function PaymentHistory({ item, phone, you, onClose, onRecord, onReverse }: { item: SettleItem; phone: boolean; you: string | null; onClose: () => void; onRecord: () => void; onReverse: (p: SettlementPayment) => void }) {
  const chips = `${item.amount} chips`;
  const body = (
    <div className="t-pay">
      <Tiles item={item} />
      {item.payments.length === 0 ? (
        <p className="t-pay__note">No payments recorded yet.</p>
      ) : (
        <ul className="t-pay__list" aria-label="Payments">
          {item.payments.map((p) => (
            // Row (settings row) unchanged, with the amount and Reverse after it. SPEC-GAP (approved P4).
            <li key={p.id} className={`c-row t-pay__entry${p.reversed ? " is-reversed" : ""}`}>
              <span className="c-row__text">
                <span className="c-row__label">{entryText(p, you ?? item.me, item.payments)}</span>
                <span className="c-row__sub">
                  {dateTime(p.at)}
                  {p.reversed ? " · reversed" : ""}
                </span>
              </span>
              <span className="c-settle__amount num t-pay__amount">{p.amount < 0 ? `−${-p.amount}` : p.amount}</span>
              {item.canRecord && p.reverses === null && !p.reversed && (
                <Chip kind="action" onClick={() => onReverse(p)} aria-label={`Reverse the payment of ${p.amount} from ${dateTime(p.at)}`}>
                  Reverse
                </Chip>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="t-pay__note">Payments are never edited or deleted. A mistake is fixed by reversing it, and both entries stay here. {PLAY_MONEY}</p>
    </div>
  );
  const canRecord = item.canRecord && statusOf(item) !== "paid";
  const footer = (
    <>
      {/* Alone (nothing left to record), Close spans a phone sheet's footer (sheet.md, owner 2026-12-09). */}
      <Button variant="secondary" onClick={onClose} className={phone && !canRecord ? "c-sheet__solo" : undefined}>
        Close
      </Button>
      {canRecord && (
        <Button variant="primary" onClick={onRecord}>
          Record payment
        </Button>
      )}
    </>
  );
  // The same words on both layouts (identical-wording rule): the desktop title carries what the phone puts below it.
  const sub = [item.where, chips].filter(Boolean).join(" · ");
  return phone ? (
    <Sheet title={whoLine(item)} sub={sub} variant="dialog" top={200} onClose={onClose} footer={footer}>
      {body}
    </Sheet>
  ) : (
    <Dialog title={`${whoLine(item)} · ${sub}`} width={520} onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}

// ---------------------------------------------------------------- L5

export const REVERSE_TITLE = "Reverse this payment?";

export function ReversePayment({ item, payment, phone, you, actions, onClose, onDone }: { item: SettleItem; payment: SettlementPayment; phone: boolean; you: string | null; actions: SettleActions; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const recorder = payment.by === (you ?? item.me) ? "you" : payment.byNickname;
  const go = async () => {
    setBusy(true);
    const r = await actions.reverse(payment.id);
    setBusy(false);
    if (r) setRefused(r);
    else onDone();
  };
  const body = (
    <>
      <p className="t-keep__text">
        The <b>{payment.amount}</b> chips {recorder} recorded on {shortDate(payment.at)} stop counting toward {owedPhrase(item)}. The entry stays in the history, with your reversal under it.
      </p>
      {refused && (
        <p className="c-field__error" role="alert">
          {refused}
        </p>
      )}
    </>
  );
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button variant="danger" onClick={() => void go()} loading={busy}>
        Reverse payment
      </Button>
    </>
  );
  return phone ? (
    <Sheet title={REVERSE_TITLE} variant="dialog" top={420} alert onClose={onClose} footer={footer}>
      {body}
    </Sheet>
  ) : (
    <Dialog title={REVERSE_TITLE} variant="alert" footer={footer}>
      {body}
    </Dialog>
  );
}

// ---------------------------------------------------------------- the three together

type Open = { kind: "record"; id: string; back: boolean } | { kind: "history"; id: string } | { kind: "reverse"; id: string; paymentId: string } | null;

/** Dev fixtures: a dialog open from the start, with an amount typed and the keyboard's height. */
export type SettleFixture = { readonly open: Exclude<Open, null>; readonly amount?: string; readonly keyboard?: number };

/**
 * Opens L3 from a row's "Record payment", L4 from its names, and L5 from L4's Reverse; the items are read live, so
 * L4 shows a new entry as soon as the ledger has it. `onRecorded` and `onReversed` report the result (a toast at the
 * table, a status line elsewhere).
 */
export function useSettleDialogs({ items, phone, you, actions, onRecorded, onReversed, fixture }: { items: readonly SettleItem[]; phone: boolean; you: string | null; actions: SettleActions; onRecorded: (item: SettleItem, amount: number) => void; onReversed: (item: SettleItem, amount: number) => void; fixture?: SettleFixture | undefined }): { openRecord: (id: string) => void; openHistory: (id: string) => void; dialog: ReactNode } {
  const [open, setOpen] = useState<Open>(fixture?.open ?? null);
  const item = open ? items.find((i) => i.id === open.id) : undefined;
  let dialog: ReactNode = null;
  if (open && item) {
    if (open.kind === "record")
      dialog = (
        <RecordPayment
          key={`record-${item.id}`}
          item={item}
          phone={phone}
          actions={actions}
          onClose={() => setOpen(open.back ? { kind: "history", id: item.id } : null)}
          onDone={(amount) => {
            setOpen(null);
            onRecorded(item, amount);
          }}
          initialText={fixture?.amount}
          keyboardInset={fixture?.keyboard}
        />
      );
    else if (open.kind === "history")
      dialog = <PaymentHistory item={item} phone={phone} you={you} onClose={() => setOpen(null)} onRecord={() => setOpen({ kind: "record", id: item.id, back: true })} onReverse={(p) => setOpen({ kind: "reverse", id: item.id, paymentId: p.id })} />;
    else {
      const payment = item.payments.find((p) => p.id === open.paymentId);
      if (payment)
        dialog = (
          <ReversePayment
            item={item}
            payment={payment}
            phone={phone}
            you={you}
            actions={actions}
            onClose={() => setOpen({ kind: "history", id: item.id })}
            onDone={() => {
              setOpen({ kind: "history", id: item.id });
              onReversed(item, payment.amount);
            }}
          />
        );
    }
  }
  return { openRecord: (id) => setOpen({ kind: "record", id, back: false }), openHistory: (id) => setOpen({ kind: "history", id }), dialog };
}

/** The status line where there is no toast slot (E7, the lifetime ledger): "Recorded 50 chips. 30 left." */
export function recordedLine(item: SettleItem, amount: number): string {
  const left = leftOf(item) - amount;
  return left <= 0 ? `Recorded ${amount} chips. ${item.youGet ? "You're" : `${item.toName} is`} paid in full.` : `Recorded ${amount} chips. ${left} left.`;
}

export function reversedLine(item: SettleItem, amount: number): string {
  return `Payment reversed. ${leftOf(item) + amount} left.`;
}
