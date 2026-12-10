import type { ChatMessage, ParticipantView, TableView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { groupByHand, mergeFeed, unreadCount } from "../src/game/feed";
import { actionsFor, adjustError } from "../src/game/players";

const msg = (id: string, alias: string | null, system = false): ChatMessage => ({ id, at: 0, alias, nickname: alias ?? "Table", text: id, system });

describe("feeds", () => {
  it("replace, append and keep the newest", () => {
    expect(mergeFeed([1, 2], [3], false, 10)).toEqual([1, 2, 3]);
    expect(mergeFeed([1, 2], [3], true, 10)).toEqual([3]);
    expect(mergeFeed([1, 2, 3], [4, 5], false, 3)).toEqual([3, 4, 5]);
  });
  it("unread counts other players' messages after the last seen one", () => {
    const list = [msg("a", "x"), msg("b", null, true), msg("c", "me"), msg("d", "y")];
    expect(unreadCount(list, null, "me")).toBe(2);
    expect(unreadCount(list, "a", "me")).toBe(1);
    expect(unreadCount(list, "d", "me")).toBe(0);
  });
  it("groups the live log by hand, newest first", () => {
    const g = groupByHand([{ id: 1, handNumber: 1, text: "a" }, { id: 2, handNumber: 1, text: "b" }, { id: 3, handNumber: 2, text: "c" }]);
    expect(g.map((x) => [x.handNumber, x.lines.length])).toEqual([[2, 1], [1, 2]]);
  });
});

describe("players tab", () => {
  const p = (o: Partial<ParticipantView>): ParticipantView => ({ alias: "b", nickname: "Ben", seat: 2, stack: 100, status: "PLAYING", connected: true, isHost: false, isCohost: false, muted: false, ...o });
  const view = (you: Partial<TableView["you"]>) => ({ ended: false, you: { alias: "a", isHost: true, canManage: true, ...you } }) as unknown as TableView;
  it("the host can do everything to others; a co-host cannot appoint; nobody acts on the host or themselves", () => {
    expect(actionsFor(view({}), p({}))).toEqual({ editStack: true, cohost: true, mute: true, remove: true, markAway: true, makeHost: false });
    expect(actionsFor(view({ isHost: false }), p({}))).toEqual({ editStack: true, cohost: false, mute: true, remove: true, markAway: true, makeHost: false });
    expect(actionsFor(view({ isHost: false, alias: "c" }), p({ alias: "h", isHost: true }))).toEqual({ editStack: true, cohost: false, mute: false, remove: false, markAway: false, makeHost: false });
    expect(actionsFor(view({}), p({ alias: "a", isHost: true }))).toEqual({ editStack: true, cohost: false, mute: false, remove: false, markAway: false, makeHost: false });
    expect(actionsFor(view({ isHost: false, canManage: false }), p({}))).toEqual({ editStack: false, cohost: false, mute: false, remove: false, markAway: false, makeHost: false });
    expect(actionsFor(view({}), p({ seat: null, nickname: "" })).editStack).toBe(false);
    // Make host (QA-06): only the host, only to a signed-in player with a name.
    expect(actionsFor(view({}), p({ account: true })).makeHost).toBe(true);
    expect(actionsFor(view({ isHost: false }), p({ account: true })).makeHost).toBe(false);
    expect(actionsFor(view({}), p({ account: true, nickname: "" })).makeHost).toBe(false);
  });
  it("stack edits need a whole number that changes the stack, and a reason", () => {
    expect(adjustError("150", "Paid cash", 100)).toBeNull();
    expect(adjustError("1.5", "Paid cash", 100)).toMatch(/whole number/);
    expect(adjustError("100", "Paid cash", 100)).toMatch(/already/);
    expect(adjustError("150", "ok", 100)).toMatch(/reason/);
  });
});
