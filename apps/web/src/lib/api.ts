import type { AccountLedger, CreateTableRequest, CreateTableResponse, ErrorBody, InvitePreview, JoinResponse } from "@vegas/protocol";
import { accessToken } from "../account/auth";
import { messageFor } from "./copy";
import { apiUrl } from "./server";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** The server's own sentence (the ledger's are written for players: "That's more than the 80 left."). */
    readonly detail?: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    // A signed-in account's access token goes in the Authorization header (never the URL).
    const token = await accessToken();
    res = await fetch(apiUrl(path), { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...init?.headers } });
  } catch {
    throw new ApiError("NETWORK", "Can't reach the table server. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (body as ErrorBody | null)?.error;
    throw new ApiError(err?.code ?? "INTERNAL", messageFor(err?.code ?? "INTERNAL", err?.message), err?.message);
  }
  return body as T;
}

/**
 * True when the game server answers its health check with JSON. While a sleeping Render server wakes up, the request
 * hangs or Render answers with its own loading page (HTML, no CORS headers): both count as not awake.
 */
let accountsOn = false;
/** The game server only lets signed-in accounts create tables (from its last health check; RQ-83). */
export function hostNeedsAccount(): boolean {
  return accountsOn;
}

export async function serverAwake(signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(apiUrl("/api/health"), { cache: "no-store", ...(signal ? { signal } : {}) });
    if (!res.ok) return false;
    const body = (await res.json()) as { ok?: unknown; accounts?: unknown };
    if (body.ok === true) accountsOn = body.accounts === true;
    return body.ok === true;
  } catch {
    return false;
  }
}

export const api = {
  createTable: (req: CreateTableRequest) => call<CreateTableResponse>("/api/tables", { method: "POST", body: JSON.stringify(req) }),
  preview: (token: string) => call<InvitePreview>(`/api/invites/${encodeURIComponent(token)}`),
  /** Following an invite link: no details needed (the nickname is asked in the seat popover). */
  join: (token: string, seatTokens: readonly string[] = []) =>
    call<JoinResponse>(`/api/invites/${encodeURIComponent(token)}/join`, { method: "POST", body: JSON.stringify(seatTokens.length > 0 ? { seatTokens } : {}) }),
  /** The signed-in account's lifetime ledger (P4, L1/L2). */
  ledger: () => call<AccountLedger>("/api/v1/me/ledger"),
  /** Records chips paid against one of your settlements; answers with the updated ledger. */
  recordPayment: (settlementId: string, amount: number) => call<AccountLedger>(`/api/v1/settlements/${encodeURIComponent(settlementId)}/payments`, { method: "POST", body: JSON.stringify({ amount }) }),
  reversePayment: (paymentId: string) => call<AccountLedger>(`/api/v1/payments/${encodeURIComponent(paymentId)}/reverse`, { method: "POST", body: "{}" }),
};
