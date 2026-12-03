/**
 * Per-tab guest identity (approved temporary deviation, security.md §4.3): the guest token lives in this tab's
 * sessionStorage so several players can be tested from one browser and a refresh keeps the seat. Fixed in Phase 3.
 */
const tokenKey = (tableId: string) => `vegas.token.${tableId}`;
const inviteKey = (tableId: string) => `vegas.invite.${tableId}`;

export function saveSeatToken(tableId: string, token: string): void {
  sessionStorage.setItem(tokenKey(tableId), token);
}

export function seatToken(tableId: string): string | null {
  return sessionStorage.getItem(tokenKey(tableId));
}

/** The host's invite path is shown once by the server; keep it in this tab so the host can copy it again. */
export function saveInvitePath(tableId: string, path: string): void {
  sessionStorage.setItem(inviteKey(tableId), path);
}

export function invitePath(tableId: string): string | null {
  return sessionStorage.getItem(inviteKey(tableId));
}

const joinedKey = (inviteToken: string) => `vegas.joined.${inviteToken}`;

/** Which table this tab already joined through an invite token, so reopening the link returns to the same seat. */
export function joinedTable(inviteToken: string): string | null {
  const tableId = sessionStorage.getItem(joinedKey(inviteToken));
  return tableId && seatToken(tableId) ? tableId : null;
}

export function saveJoined(inviteToken: string, tableId: string): void {
  sessionStorage.setItem(joinedKey(inviteToken), tableId);
}

/** Random id for intents; getRandomValues works on plain-http LAN origins where randomUUID does not. */
export function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
