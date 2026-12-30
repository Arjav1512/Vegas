/**
 * Compression inside our own messages (owner's D7, 2026-12-15; security.md §3.4). Render's edge doesn't negotiate
 * WebSocket permessage-deflate (SEC-03), so where a connection didn't get it, and the client said it can unpack them
 * (HELLO `compress`), the server deflates messages itself and sends them as binary frames. The rules:
 * - each message on its own: a fresh raw-DEFLATE compressor per message, no shared dictionary or context;
 * - never a message that carries cards: any card token ("Ah", "Td", …) anywhere in it, even inside other text, keeps the
 *   message a plain text frame. Hole cards are the secret; nicknames (text players choose) are in almost every table
 *   message, so a message with cards is treated as if it also had chosen text, and is never compressed;
 * - only messages over COMPRESS_MIN bytes, and only when the compressed form is smaller.
 */
import { deflateRawSync } from "node:zlib";

export const COMPRESS_MIN = 256;
/**
 * A card token standing on its own anywhere in the text: "Ah" as a JSON string, or inside a longer one ("dealt Ah Kd").
 * Deliberately broad: a false match ("As you like") only costs that message its compression.
 */
const CARD = /(?<![A-Za-z0-9])[2-9TJQKA][cdhs](?![A-Za-z0-9])/;

/** True when the message mentions a card anywhere (then it is never compressed). */
export function carriesCards(json: string): boolean {
  return CARD.test(json);
}

/**
 * True when the message carries a player's own made-hand label with content (security.md §3.4). The label is sent at a
 * fixed width, but DEFLATE strips the padding, so compressing it would put the hand back into the frame size; such a
 * frame is therefore never compressed. A null (or deleted) handLabel carries nothing and is left to the usual rules.
 */
export function carriesHandLabel(msg: unknown): boolean {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as { type?: string; table?: { you?: { handLabel?: unknown } }; ops?: readonly (readonly unknown[])[] };
  if (m.type === "SNAPSHOT") return typeof m.table?.you?.handLabel === "string";
  if (m.type === "SNAPSHOT_DIFF" && Array.isArray(m.ops)) {
    return m.ops.some((op) => {
      const path = op[0];
      return op.length === 2 && Array.isArray(path) && path[path.length - 1] === "handLabel" && typeof op[1] === "string";
    });
  }
  return false;
}

/** The frame to send: the JSON text, or (where allowed and worth it) its raw-DEFLATE bytes as a binary frame. */
export function encodeForWire(msg: unknown, compress: boolean): string | Buffer {
  const json = JSON.stringify(msg);
  if (!compress || json.length <= COMPRESS_MIN || carriesCards(json) || carriesHandLabel(msg)) return json;
  const packed = deflateRawSync(json);
  return packed.length < Buffer.byteLength(json) ? packed : json;
}
