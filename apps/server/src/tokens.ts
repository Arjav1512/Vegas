/** Opaque tokens: ≥ 128 bits from the CSPRNG, URL-safe; only SHA-256 hashes are stored (security.md §6). */
import { createHash, randomBytes } from "node:crypto";

export const TOKEN_BYTES = 16; // 128 bits

export function newToken(bytes = TOKEN_BYTES): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function newId(prefix: string, bytes = 9): string {
  return `${prefix}_${randomBytes(bytes).toString("base64url")}`;
}
