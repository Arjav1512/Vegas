import type { TableView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { draftChanges, draftFrom, draftProblem, GAME_KEYS, parsePresets, withPreset } from "../src/game/settings";
import { CONFIG } from "./fixtures";

const view = (pending: TableView["pendingSettings"] = null) => ({ config: CONFIG, pendingSettings: pending }) as unknown as TableView;

describe("settings window", () => {
  it("game keys exclude settings that apply at once", () => {
    expect(GAME_KEYS).toContain("bigBlind");
    expect(GAME_KEYS).toContain("runItTwice");
    expect(GAME_KEYS).not.toContain("chatEnabled");
    expect(GAME_KEYS).not.toContain("allowRebuys");
  });
  it("the draft starts from what the next hand will use (pending changes included); only differences are sent", () => {
    const v = view({ bigBlind: 4 });
    const d = draftFrom(v);
    expect(d.bigBlind).toBe(4);
    expect(draftChanges(v, d)).toEqual({});
    expect(draftChanges(v, { ...d, runItTwice: true, bigBlind: 4 })).toEqual({ runItTwice: true });
  });
  it("mirrors the server's cross-field checks", () => {
    const d = draftFrom(view());
    expect(draftProblem(d)).toBeNull();
    expect(draftProblem({ ...d, smallBlind: 5 })).toMatch(/big blind/);
    expect(draftProblem({ ...d, ante: 3 })).toMatch(/ante/);
    expect(draftProblem({ ...d, bigBlind: 50, minBuyIn: 40, smallBlind: 1 })).toMatch(/buy-in/);
  });
  it("presets: parsed defensively, unknown keys dropped, replaced by name", () => {
    expect(parsePresets("not json")).toEqual([]);
    expect(parsePresets(JSON.stringify([{ name: "Friday", settings: { bigBlind: 4, chatEnabled: false, hack: 1 } }, { nope: true }]))).toEqual([{ name: "Friday", settings: { bigBlind: 4 } }]);
    const list = withPreset([{ name: "Friday", settings: { bigBlind: 4 } }], { name: "friday", settings: { bigBlind: 10 } });
    expect(list).toEqual([{ name: "friday", settings: { bigBlind: 10 } }]);
  });
});
