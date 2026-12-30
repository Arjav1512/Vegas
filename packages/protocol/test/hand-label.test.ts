// A player's own made-hand name is sent at a fixed width so its size never reveals the hand (security.md §3.4).
// maskHandLabel pads to a width set only by the public board count; readHandLabel reads the name back.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LABEL_WIDTH_PER_BOARD, maskHandLabel, readHandLabel } from "../src/index";

// The longest names the engine can produce (describeHand), one board and the two-board join.
const LONGEST_ONE_BOARD = "Full house, sevens full of sevens"; // 33 chars, the longest single-board label
const LONGEST_TWO_BOARD = `Board 1: ${LONGEST_ONE_BOARD} · Board 2: ${LONGEST_ONE_BOARD}`;

describe("maskHandLabel: a hand label the same size whatever the hand", () => {
  it("pads every one-board label to exactly one width, whatever the hand", () => {
    const labels = [null, "High card, king", "Pair of twos", "Pair of aces", "Two pair, kings and queens", LONGEST_ONE_BOARD, "Royal flush"];
    const widths = new Set(labels.map((l) => maskHandLabel(l, 1).length));
    expect([...widths]).toEqual([LABEL_WIDTH_PER_BOARD]);
  });

  it("pads every two-board label to exactly twice the width", () => {
    const labels = [null, "Board 1: Pair of eights · Board 2: Pair of nines", LONGEST_TWO_BOARD];
    const widths = new Set(labels.map((l) => maskHandLabel(l, 2).length));
    expect([...widths]).toEqual([2 * LABEL_WIDTH_PER_BOARD]);
  });

  it("leaves margin: the longest real labels still fit (padEnd would otherwise overflow the fixed width)", () => {
    expect(LONGEST_ONE_BOARD.length).toBeLessThanOrEqual(LABEL_WIDTH_PER_BOARD);
    expect(LONGEST_TWO_BOARD.length).toBeLessThanOrEqual(2 * LABEL_WIDTH_PER_BOARD);
  });

  it("readHandLabel recovers the name, and reads all-blank as no made hand", () => {
    expect(readHandLabel(maskHandLabel("Pair of kings", 1))).toBe("Pair of kings");
    expect(readHandLabel(maskHandLabel(LONGEST_TWO_BOARD, 2))).toBe(LONGEST_TWO_BOARD);
    expect(readHandLabel(maskHandLabel(null, 1))).toBeNull();
    expect(readHandLabel(maskHandLabel("", 1))).toBeNull();
    expect(readHandLabel(null)).toBeNull();
    // A long all-blank value (the padded "no made hand" case) reads as none and is handled in linear time.
    expect(readHandLabel(" ".repeat(4096))).toBeNull();
  });

  it("round-trips any label through mask then read (trailing spaces in a real name would be lost, and none have them)", () => {
    fc.assert(
      fc.property(fc.option(fc.string({ maxLength: 40 }).filter((s) => s === s.replace(/ +$/, "")), { nil: null }), fc.integer({ min: 1, max: 2 }), (label, boards) => {
        const wire = maskHandLabel(label, boards);
        expect(wire.length).toBe(boards * LABEL_WIDTH_PER_BOARD);
        expect(readHandLabel(wire)).toBe(label === null || label === "" ? null : label);
      }),
    );
  });
});
