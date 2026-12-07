// A4 · Keep this session on your account? (docs/design-system/screens/A4KeepSession.md; RQ-7, security.md §4.4).
// A guest signs in (A1), then confirms; the seat, buy-ins and results of this session move to the account. Only this
// session: earlier ones stay as they were. The same full title on desktop and phone (identical wording rule).
import type { ClientMessage, ServerMessage } from "@vegas/protocol";
import { useState, type ReactNode } from "react";
import { Button } from "../ui/controls";
import { Dialog, Sheet } from "../ui/panels";
import { accessToken, useAccount } from "./auth";
import { requestSignIn } from "./SignInHost";
import "./account.css";

type Reply = Extract<ServerMessage, { type: "ACK" | "REJECT" }>;
/** The table's send (useTableSocket), which resolves with the ACK or REJECT. */
export type LinkSend = (msg: Omit<Extract<ClientMessage, { type: "LINK_ACCOUNT" }>, "intentId">, opts?: { quiet?: boolean }) => Promise<unknown>;

export const KEEP_TITLE = "Keep this session on your account?";

export function KeepSessionDialog({ tableName, email, phone, busy, onKeep, onCancel, keyboardInset }: { tableName: string; email: string; phone: boolean; busy: boolean; onKeep: () => void; onCancel: () => void; keyboardInset?: number }) {
  const body = (
    <p className="t-keep__text">
      Your seat, buy-ins and results from <b>{tableName}</b> move to <b>{email}</b>. Earlier sessions stay as they were.
    </p>
  );
  const footer = (
    <>
      <Button variant="secondary" onClick={onCancel} disabled={busy}>
        Not now
      </Button>
      <Button variant="primary" onClick={onKeep} loading={busy}>
        Keep it
      </Button>
    </>
  );
  return phone ? (
    <Sheet title={KEEP_TITLE} variant="dialog" top={420} alert onClose={onCancel} footer={footer} keyboardInset={keyboardInset}>
      {body}
    </Sheet>
  ) : (
    <Dialog title={KEEP_TITLE} variant="alert" footer={footer}>
      {body}
    </Dialog>
  );
}

/**
 * The guest-to-account flow: `start()` asks for sign-in if needed, then shows A4; Keep it sends LINK_ACCOUNT.
 * `onResult` reports success (A5) or the server's refusal message ("That account already has a seat at this table.",
 * "Your sign-in has expired. Sign in again.").
 */
export function useKeepSession({ tableName, send, phone, onResult }: { tableName: string; send: LinkSend; phone: boolean; onResult: (r: { ok: true } | { ok: false; message: string }) => void }): { start: (() => void) | undefined; dialog: ReactNode } {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const keep = async () => {
    setBusy(true);
    const token = await accessToken();
    const reply = token ? ((await send({ type: "LINK_ACCOUNT", accessToken: token }, { quiet: true })) as Reply | undefined) : null;
    setBusy(false);
    setOpen(false);
    if (reply?.type === "ACK") onResult({ ok: true });
    else onResult({ ok: false, message: reply?.message ?? "Your sign-in has expired. Sign in again." });
  };
  const start = account.available ? () => (account.email ? setOpen(true) : requestSignIn(() => setOpen(true))) : undefined;
  const dialog = open && account.email ? <KeepSessionDialog tableName={tableName} email={account.email} phone={phone} busy={busy} onKeep={() => void keep()} onCancel={() => setOpen(false)} /> : null;
  return { start, dialog };
}
