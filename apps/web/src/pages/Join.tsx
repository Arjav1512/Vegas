import { useEffect, useState } from "react";
import { ApiError, api } from "../lib/api";
import { navigate } from "../lib/router";
import { LinkInvalid } from "./LinkInvalid";
import { joinedTable, saveInvitePath, saveJoined, saveSeatToken } from "../lib/session";

/** One join per invite token per page load (React StrictMode runs effects twice in development). */
const inFlight = new Map<string, Promise<string>>();

function joinOnce(token: string): Promise<string> {
  const existing = joinedTable(token);
  if (existing) return Promise.resolve(existing);
  let p = inFlight.get(token);
  if (!p) {
    p = api.join(token).then((r) => {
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
      <main className="page">
        <div className="panel">
          <h1 className="brand">VEGAS</h1>
          <p className="error" role="alert">
            {error}
          </p>
        </div>
      </main>
    );
  }
  return (
    <main className="page">
      <p className="loading">Opening the table…</p>
    </main>
  );
}
