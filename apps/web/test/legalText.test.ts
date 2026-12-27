// Guards the privacy notice against claiming more than Vegas actually stores. The sentences live in
// src/pages/legalText.ts (plain strings, no DOM) so they can be checked here; Legal.tsx renders them verbatim.
import { describe, expect, it } from "vitest";
import { PRIVACY_BROWSER, PRIVACY_CHAT, PRIVACY_GAME_HISTORY } from "../src/pages/legalText";

describe("privacy notice: what Vegas really stores", () => {
  it("does not list chat among the stored game history", () => {
    // Chat is live-only; the kept-history sentence must not imply it is retained.
    expect(PRIVACY_GAME_HISTORY.toLowerCase()).not.toContain("chat");
  });

  it("states plainly that chat is not kept, not in the database, and cleared at session end", () => {
    const c = PRIVACY_CHAT.toLowerCase();
    expect(c).toContain("aren't kept");
    expect(c).toContain("never written to the database");
    expect(c).toContain("cleared when the session ends");
  });

  it("names the browser storage the app actually uses beyond the seat token", () => {
    const b = PRIVACY_BROWSER.toLowerCase();
    expect(b).toContain("nickname");
    expect(b).toContain("preferences");
    expect(b).toContain("no advertising, no analytics and no tracking cookies");
  });
});
