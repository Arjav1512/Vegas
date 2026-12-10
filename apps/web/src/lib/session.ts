/**
 * A guest's seat at each table (security.md §4.3; owner, 2026-12-09; QA-02): the seat token lives in this browser's
 * localStorage, per table, so a new tab or reopening the link keeps the seat. It is cleared when the session ends.
 * (An HTTP-only cookie can't work: the game server is on another site, and Safari blocks its cookies.)
 */
const tokenKey = (tableId: string) => `vegas.token.${tableId}`;
const inviteKey = (tableId: string) => `vegas.invite.${tableId}`;

export function saveSeatToken(tableId: string, token: string): void {
  localStorage.setItem(tokenKey(tableId), token);
}

export function seatToken(tableId: string): string | null {
  return localStorage.getItem(tokenKey(tableId));
}

/** The host's invite path is shown once by the server; keep it in this tab so the host can copy it again. */
export function saveInvitePath(tableId: string, path: string): void {
  localStorage.setItem(inviteKey(tableId), path);
}

export function invitePath(tableId: string): string | null {
  return localStorage.getItem(inviteKey(tableId));
}

const joinedKey = (inviteToken: string) => `vegas.joined.${inviteToken}`;

/** Which table this tab already joined through an invite token, so reopening the link returns to the same seat. */
export function joinedTable(inviteToken: string): string | null {
  const tableId = localStorage.getItem(joinedKey(inviteToken));
  return tableId && seatToken(tableId) ? tableId : null;
}

export function saveJoined(inviteToken: string, tableId: string): void {
  localStorage.setItem(joinedKey(inviteToken), tableId);
}

/** This browser's seat tokens (up to 10): a join sends them, so a table it already sits at gives the same seat back. */
export function seatTokens(): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length && out.length < 10; i++) {
    const k = localStorage.key(i);
    const v = k?.startsWith("vegas.token.") ? localStorage.getItem(k) : null;
    if (v) out.push(v);
  }
  return out;
}

/** Forgets this browser's seat at a table: the session ended (owner, 2026-12-09). */
export function clearSeat(tableId: string): void {
  localStorage.removeItem(tokenKey(tableId));
  localStorage.removeItem(inviteKey(tableId));
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith("vegas.joined.") && localStorage.getItem(k) === tableId) localStorage.removeItem(k);
  }
}

/** Random id for intents; getRandomValues works on plain-http LAN origins where randomUUID does not. */
export function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
