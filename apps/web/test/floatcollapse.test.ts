// Float panels collapse to the rail while the acting seat is under them (foundations §3.2, P11b).
import { describe, expect, it } from "vitest";
import { seatUnderFloat } from "../src/table/useFloatCollapse";
import { NOW, SCREENS } from "../src/dev/fixtures";

describe("float panel collapse (P11b)", () => {
  const v = SCREENS.S6PreActions!.view;
  it("Leo (right, upper) is under the panel; Maya (top) is not; your own turn never collapses it", () => {
    expect(seatUnderFloat({ ...v, turn: { seat: 8, deadline: NOW, timeBank: false } })).toBe(true);
    expect(seatUnderFloat({ ...v, turn: { seat: 6, deadline: NOW, timeBank: false } })).toBe(false);
    expect(seatUnderFloat({ ...v, turn: { seat: 1, deadline: NOW, timeBank: false } })).toBe(false);
    expect(seatUnderFloat({ ...v, turn: null })).toBe(false);
  });
});
