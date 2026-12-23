import { describe, expect, it } from "vitest";
import { CODE_LIFETIME_MS, codeComplete, codeExpired } from "../src/account/auth";

// The code field and the expiry logic for the emailed sign-in code (A8).

describe("emailed code: accepted length", () => {
  it("accepts a code of six, seven or eight digits", () => {
    expect(codeComplete("123456")).toBe(true);
    expect(codeComplete("1234567")).toBe(true);
    expect(codeComplete("12345678")).toBe(true);
  });

  it("rejects anything shorter, longer, or not all digits", () => {
    expect(codeComplete("12345")).toBe(false); // five digits
    expect(codeComplete("123456789")).toBe(false); // nine digits
    expect(codeComplete("12a456")).toBe(false); // a letter
    expect(codeComplete("")).toBe(false);
    expect(codeComplete("12 456")).toBe(false); // a space
  });
});

describe("emailed code: how long it works", () => {
  it("treats the code as current before the lifetime and expired at or after it", () => {
    expect(CODE_LIFETIME_MS).toBe(5 * 60 * 1000);
    expect(codeExpired(0, 4 * 60 * 1000)).toBe(false); // four minutes: still current
    expect(codeExpired(0, 5 * 60 * 1000)).toBe(true); // five minutes: expired
    expect(codeExpired(0, 9 * 60 * 1000)).toBe(true);
  });

  it("defaults the second argument to now", () => {
    expect(codeExpired(Date.now())).toBe(false);
    expect(codeExpired(Date.now() - 6 * 60 * 1000)).toBe(true);
  });
});
