/**
 * Encryption of private event payloads at rest (TD-014, ADR 0005): hole cards and discards (SEAT_PRIVATE), and later
 * seeds and deck data (SYSTEM_RESTRICTED), are encrypted in the game server before they reach the database, so the
 * database never holds them in plaintext. AES-256-GCM with a random 96-bit IV per payload; the event's stream and
 * sequence number are bound in as additional data, so a ciphertext cannot be moved to another event.
 *
 * Layout: version (1 byte, 0x01) · IV (12) · tag (16) · ciphertext.
 * The key must be backed up outside the repository: without it the encrypted history cannot be read.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class EventKeyError extends Error {}

/** Parses EVENT_KEY: 32 random bytes, base64 (standard or URL-safe). */
export function parseEventKey(value: string | undefined): Buffer {
  const key = value ? Buffer.from(value.trim(), "base64") : Buffer.alloc(0);
  if (key.length !== 32) throw new EventKeyError("EVENT_KEY must be 32 random bytes, base64-encoded (for example: openssl rand -base64 32).");
  return key;
}

function aad(streamId: string, seq: number): Buffer {
  return Buffer.from(`vegas.event:${streamId}:${seq}`, "utf8");
}

export function encryptPayload(key: Buffer, streamId: string, seq: number, payload: unknown): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(streamId, seq));
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

export function decryptPayload(key: Buffer, streamId: string, seq: number, data: Uint8Array): Record<string, unknown> {
  const buf = Buffer.from(data);
  if (buf.length < 1 + IV_BYTES + TAG_BYTES || buf[0] !== VERSION) throw new Error(`event ${streamId}#${seq}: unknown encrypted payload format`);
  const iv = buf.subarray(1, 1 + IV_BYTES);
  const tag = buf.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(aad(streamId, seq));
  decipher.setAuthTag(tag);
  const text = Buffer.concat([decipher.update(buf.subarray(1 + IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
  return JSON.parse(text) as Record<string, unknown>;
}
