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
