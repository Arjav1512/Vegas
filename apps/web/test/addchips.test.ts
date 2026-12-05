// Add chips (P13): the note says when the chips arrive and who approves them.
import { describe, expect, it } from "vitest";
import { addChipsNote } from "../src/table/counter/AddChips";
import { SCREENS } from "../src/dev/fixtures";

describe("add chips note (P13)", () => {
  const host = SCREENS.P13AddChips!.view;
  const player = { ...host, you: { ...host.you, isHost: false, canManage: false } };
  it("host: no approval; mid-hand: before the next hand", () => {
    expect(addChipsNote(host, true)).toBe("Added before the next hand. As host you don't need approval. Logged in the ledger.");
    expect(addChipsNote(host, false)).toBe("Added now. As host you don't need approval. Logged in the ledger.");
  });
  it("players: with approval on, they wait for the host or a co-host", () => {
    expect(addChipsNote(player, false)).toBe("Added now. Logged in the ledger.");
    expect(addChipsNote({ ...player, config: { ...player.config, approveAddedChips: true } }, true)).toBe("Added before the next hand once the host or a co-host approves. Logged in the ledger.");
  });
});
