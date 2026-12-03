import type { CreateTableRequest, CreateTableResponse, ErrorBody, InvitePreview, JoinResponse } from "@vegas/protocol";
import { messageFor } from "./copy";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiError("NETWORK", "Can't reach the game server. Is it running?");
  }
  const body = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (body as ErrorBody | null)?.error;
    throw new ApiError(err?.code ?? "INTERNAL", messageFor(err?.code ?? "INTERNAL", err?.message));
  }
  return body as T;
}

export const api = {
  createTable: (req: CreateTableRequest) => call<CreateTableResponse>("/api/tables", { method: "POST", body: JSON.stringify(req) }),
  preview: (token: string) => call<InvitePreview>(`/api/invites/${encodeURIComponent(token)}`),
  /** Following an invite link: no details needed (the nickname is asked in the seat popover). */
  join: (token: string) => call<JoinResponse>(`/api/invites/${encodeURIComponent(token)}/join`, { method: "POST", body: "{}" }),
};
