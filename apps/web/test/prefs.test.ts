// Per-viewer theme, deck and motion preferences (docs/design-system/screens/P4SettingsPrefs.md, foundations §1.3, §6).
import { describe, expect, it } from "vitest";
import { applyPrefsToRoot, defaultPrefs, effectiveFourColour, parsePrefs, speedFactor } from "../src/lib/prefs";

function fakeRoot(): HTMLElement {
  return { dataset: {} } as unknown as HTMLElement;
}

describe("theme preferences", () => {
  it("default to Jade with the deck matched to the table", () => {
    expect(defaultPrefs(false)).toMatchObject({ theme: "jade", matchDeck: true, fourColour: false });
  });

  it("keep a stored theme and reject unknown ones", () => {
    expect(parsePrefs(JSON.stringify({ theme: "ink" }), false).theme).toBe("ink");
    expect(parsePrefs(JSON.stringify({ theme: "classic-red" }), false).theme).toBe("jade");
    expect(parsePrefs(JSON.stringify({ matchDeck: false }), false).matchDeck).toBe(false);
  });

  it("match the deck to the theme unless the viewer turns matching off", () => {
    const p = defaultPrefs(false);
    expect(effectiveFourColour({ ...p, theme: "jade" })).toBe(false);
    expect(effectiveFourColour({ ...p, theme: "oxblood" })).toBe(false);
    expect(effectiveFourColour({ ...p, theme: "ink" })).toBe(true);
    expect(effectiveFourColour({ ...p, theme: "carbon" })).toBe(true);
    expect(effectiveFourColour({ ...p, theme: "ink", matchDeck: false, fourColour: false })).toBe(false);
    expect(effectiveFourColour({ ...p, theme: "jade", matchDeck: false, fourColour: true })).toBe(true);
  });

  it("put theme, motion, deck and card options on the document root", () => {
    const root = fakeRoot();
    applyPrefsToRoot({ ...defaultPrefs(false), theme: "oxblood", animation: "fast", largeIndex: true }, root, false);
    expect(root.dataset).toEqual({ theme: "oxblood", motion: "fast", deck: "two-colour", largeIndex: "true", largerCards: "false" });
  });

  it("let the system's reduced-motion setting force animations off", () => {
    const root = fakeRoot();
    applyPrefsToRoot({ ...defaultPrefs(false), animation: "fast" }, root, true);
    expect(root.dataset.motion).toBe("off");
  });

  it("take animation speeds from the motion tokens", () => {
    expect([speedFactor("off"), speedFactor("normal"), speedFactor("fast")]).toEqual([0, 1, 0.6]);
  });
});
