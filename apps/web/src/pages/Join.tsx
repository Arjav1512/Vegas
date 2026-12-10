import { useEffect, useState } from "react";
import { ApiError, api } from "../lib/api";
import { navigate } from "../lib/router";
import { EntryLoading, EntryNotice, LinkInvalid } from "./LinkInvalid";
import { joinedTable, saveInvitePath, saveJoined, saveSeatToken, seatTokens } from "../lib/session";

/** One join per invite token per page load (React StrictMode runs effects twice in development). */
const inFlight = new Map<string, Promise<string>>();

function joinOnce(token: string): Promise<string> {
  const existing = joinedTable(token);
  if (existing) return Promise.resolve(existing);
  let p = inFlight.get(token);
  if (!p) {
    // The seat tokens this browser holds go along: a table it already sits at (through an older link, say) gives the
    // same seat back, never a second one (QA-02).
    p = api.join(token, seatTokens()).then((r) => {
      saveSeatToken(r.tableId, r.guestToken);
      saveJoined(token, r.tableId);
      saveInvitePath(r.tableId, `/join/${token}`);
      return r.tableId;
    });
    inFlight.set(token, p);
    p.catch(() => inFlight.delete(token));
  }
  return p;
}

/**
 * The invite link opens the table straight away (Q5): the visitor sees the table's public state and picks a seat;
 * the nickname and stack are asked in the seat popover.
 */
export function Join({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    joinOnce(token).then(
      (tableId) => navigate(`/t/${tableId}`, { replace: true }),
      (err: unknown) => {
        // E5: an unknown or expired invite is "This table link doesn't work"; anything else says what went wrong.
        if (err instanceof ApiError && (err.code === "INVITE_INVALID" || err.code === "INVITE_EXPIRED")) setInvalid(true);
        else setError(err instanceof ApiError ? err.message : "Could not open this invite.");
      },
    );
  }, [token]);
  if (invalid) return <LinkInvalid />;
  if (error) {
    return (
      // SPEC-GAP: a join that fails for another reason (the server is down, the table is closed) is not drawn; it uses
      // the E5 layout with the server's message.
      <EntryNotice icon="x" title="Couldn't open this invite">
        <span role="alert">{error}</span>
      </EntryNotice>
    );
  }
  return (
    <EntryLoading text="Opening the table…" />
  );
}
