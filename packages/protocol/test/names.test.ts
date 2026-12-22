// Names that can't impersonate each other (SEC-06, security audit 2026-12-09).
import { describe, expect, it } from "vitest";
import { cleanChat, cleanName, LIMITS, nameSkeleton } from "../src/index";

const name = (s: string) => cleanName(s, LIMITS.nickname, "Nickname");

describe("names are normalized: NFKC, no invisible or bidirectional characters (SEC-06)", () => {
  it("drops zero-width and bidi characters, and folds full-width letters", () => {
    expect(name("Bob​")).toEqual({ ok: true, value: "Bob" });
    expect(name("‮bo‬B")).toEqual({ ok: true, value: "boB" });
    expect(name("⁦Bob⁩")).toEqual({ ok: true, value: "Bob" });
    expect(name("Ｂｏｂ")).toEqual({ ok: true, value: "Bob" });
    expect(name("B­ob")).toEqual({ ok: true, value: "Bob" }); // soft hyphen
  });

  it("keeps emoji sequences and accents", () => {
    expect(name("Mai 👩‍👧")).toEqual({ ok: true, value: "Mai 👩‍👧" });
    expect(name("José")).toEqual({ ok: true, value: "José" });
    expect(name("Дима")).toEqual({ ok: true, value: "Дима" });
  });

  it("refuses text the store cannot hold: a lone surrogate or a NUL in a name, table name, reason or chat", () => {
    // A lone UTF-16 surrogate (half of a pair) is not valid UTF-8; it must never reach a stored payload.
    expect(name("A\ud800B").ok).toBe(false); // lone high surrogate
    expect(name("A\udc00B").ok).toBe(false); // lone low surrogate
    expect(name("A\u0000B").ok).toBe(false); // NUL
    expect(cleanName("tbl\ud834", LIMITS.tableName, "Table name").ok).toBe(false);
    expect(cleanName("why\udfff", LIMITS.reason, "Reason").ok).toBe(false);
    expect(cleanChat("hi \ud800 there").ok).toBe(false);
    expect(cleanChat("end\u0000").ok).toBe(false);
  });

  it("still accepts valid text and emoji (paired surrogates) after the encoding check", () => {
    expect(name("Mai 👩‍👧").ok).toBe(true); // paired surrogates = one astral code point
    expect(cleanChat("nice hand 🙂, that river 🂱").ok).toBe(true);
  });

  it("refuses names that mix Latin with Cyrillic or Greek letters", () => {
    expect(name("Bоb").ok).toBe(false); // Cyrillic o
    expect(name("Βob").ok).toBe(false); // Greek capital beta
  });

  it("refuses a name that is only invisible characters", () => {
    expect(name("​​​").ok).toBe(false);
  });

  it("chat drops bidirectional controls", () => {
    expect(cleanChat("pay ‮sam‬ please")).toEqual({ ok: true, value: "pay sam please" });
  });
});

describe("look-alike names share a skeleton", () => {
  it.each([
    ["Bob", "bob"],
    ["Bob", "B0b"],
    ["Bill", "BiII"],
    ["Bill", "Bi11"],
    ["Mom", "Rnom"],
    ["Bob", "Bob​"],
    ["José", "Jose"],
    ["Pam", "Рам"], // all Cyrillic: er, a, em
    ["Tom", "Τοm".replace("m", "μ").replace("μ", "м")], // Greek tau and omicron, Cyrillic em
  ])("%s ~ %s", (a, b) => {
    expect(nameSkeleton(a)).toBe(nameSkeleton(b));
  });

  it("different names stay different", () => {
    expect(nameSkeleton("Bob")).not.toBe(nameSkeleton("Rob"));
    expect(nameSkeleton("Maya")).not.toBe(nameSkeleton("Mia"));
  });
});
