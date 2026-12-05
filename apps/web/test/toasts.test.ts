import { describe, expect, it } from "vitest";
import { addToast, type ToastItem } from "../src/table/toasts";

const t = (id: number, text: string, kind: ToastItem["kind"] = "info"): ToastItem => ({ id, kind, text });

describe("toast stack (E3)", () => {
  it("keeps at most three, newest first", () => {
    let list: ToastItem[] = [];
    for (let i = 1; i <= 4; i++) list = addToast(list, t(i, `n${i}`));
    expect(list.map((x) => x.text)).toEqual(["n4", "n3", "n2"]);
  });
  it("the same text again replaces the older copy", () => {
    const list = addToast([t(1, "Invite link copied", "success"), t(2, "other")], t(3, "Invite link copied", "success"));
    expect(list.map((x) => x.id)).toEqual([3, 2]);
  });
});
