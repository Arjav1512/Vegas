// Private event payloads are encrypted before storage (TD-014): round trip, tamper detection, binding to the event.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptPayload, encryptPayload, EventKeyError, parseEventKey } from "../src/persist/crypto";

const key = randomBytes(32);
const payload = { seat: 3, cards: ["Ah", "Kd"] };

describe("event payload encryption", () => {
  it("round-trips and never contains the plaintext", () => {
    const enc = encryptPayload(key, "tbl_x:hand:4", 2, payload);
    expect(enc.toString("latin1")).not.toContain("Ah");
    expect(enc.toString("latin1")).not.toContain("cards");
    expect(decryptPayload(key, "tbl_x:hand:4", 2, enc)).toEqual(payload);
    // A fresh IV each time: the same payload never encrypts to the same bytes.
    expect(encryptPayload(key, "tbl_x:hand:4", 2, payload).equals(enc)).toBe(false);
  });

  it("rejects a changed byte, the wrong key, or the ciphertext of another event", () => {
    const enc = encryptPayload(key, "tbl_x:hand:4", 2, payload);
    const flipped = Buffer.from(enc);
    flipped[flipped.length - 1]! ^= 1;
    expect(() => decryptPayload(key, "tbl_x:hand:4", 2, flipped)).toThrow();
    expect(() => decryptPayload(randomBytes(32), "tbl_x:hand:4", 2, enc)).toThrow();
    expect(() => decryptPayload(key, "tbl_x:hand:4", 3, enc)).toThrow();
    expect(() => decryptPayload(key, "tbl_y:hand:4", 2, enc)).toThrow();
  });

  it("accepts only a 32-byte base64 key", () => {
    expect(parseEventKey(key.toString("base64"))).toHaveLength(32);
    expect(parseEventKey(key.toString("base64url"))).toHaveLength(32);
    expect(() => parseEventKey(undefined)).toThrow(EventKeyError);
    expect(() => parseEventKey(randomBytes(16).toString("base64"))).toThrow(EventKeyError);
  });
});
