// Settle-up rows (P4): who may record, the 30-day window for hosts, the second line, L3's amount check and L5's words.
import { RESULTS_WINDOW_MS, type AccountSettlement, type SettlementTransfer } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { amountProblem, countLine, fromAccount, fromTransfer, owedPhrase, statusOf, subLine, whoLine } from "../src/ledger/settle";

const t = (over: Partial<SettlementTransfer> = {}): SettlementTransfer => ({ id: "stl_abcdefgh12", from: "sp_ollie", fromNickname: "Ollie", to: "sp_raj", toNickname: "Raj", amount: 302, paid: false, paidAmount: 0, payments: [], ...over });
const END = "2026-11-08T20:00:00.000Z";
const AT = Date.parse(END) + 60_000;

describe("rows from the table's ledger", () => {
  it("the payer and payee always record; the host and co-hosts only within 30 days; others never", () => {
    expect(fromTransfer(t(), "sp_ollie", false, END, AT)).toMatchObject({ from: "You", to: "Raj", youPay: true, canRecord: true });
    expect(fromTransfer(t(), "sp_raj", false, END, AT)).toMatchObject({ from: "Ollie", to: "you", youGet: true, canRecord: true });
    expect(fromTransfer(t(), "sp_nina", false, END, AT)!.canRecord).toBe(false);
    expect(fromTransfer(t(), "sp_host", true, END, Date.parse(END) + RESULTS_WINDOW_MS - 1)!.canRecord).toBe(true);
    expect(fromTransfer(t(), "sp_host", true, END, Date.parse(END) + RESULTS_WINDOW_MS)!.canRecord).toBe(false);
    expect(fromTransfer(t(), "sp_ollie", false, END, Date.parse(END) + 2 * RESULTS_WINDOW_MS)!.canRecord).toBe(true);
  });

  it("a transfer without an id (a preview, or a session before P4) is not a payable row", () => {
    const { id: _id, ...preview } = t();
    expect(fromTransfer(preview, "sp_ollie", false, END, AT)).toBeNull();
  });

  it("status, the second line and the count", () => {
    const partly = fromTransfer(t({ paidAmount: 100 }), "sp_nina", false, END, AT)!;
    expect(statusOf(partly)).toBe("partly");
    expect(subLine(partly)).toBe("100 paid · 202 left");
    expect(subLine(fromTransfer(t(), "sp_nina", false, END, AT)!)).toBeUndefined();
    expect(statusOf({ amount: 5, paid: 5 })).toBe("paid");
    expect(countLine([{ amount: 5, paid: 5 }, { amount: 5, paid: 2 }, { amount: 5, paid: 0 }])).toBe("1 of 3 paid · 1 partly paid");
    expect(countLine([{ amount: 5, paid: 5 }, { amount: 5, paid: 0 }])).toBe("1 of 2 paid");
  });

  it("L5's words from each side", () => {
    expect(owedPhrase(fromTransfer(t(), "sp_ollie", false, END, AT)!)).toBe("what you owe Raj");
    expect(owedPhrase(fromTransfer(t(), "sp_raj", false, END, AT)!)).toBe("what Ollie owes you");
    expect(owedPhrase(fromTransfer(t(), "sp_host", true, END, AT)!)).toBe("what Ollie owes Raj");
  });
});

describe("rows from the lifetime ledger", () => {
  const s = (over: Partial<AccountSettlement> = {}): AccountSettlement => ({
    id: "stl_abcdefgh12",
    tableId: "tbl_x",
    tableName: "Friday Night",
    endedAt: "2026-11-29T12:00:00.000Z", // midday UTC: Nov 29 in every time zone the tests run in
    from: { nickname: "Maya", you: true, guest: false },
    to: { nickname: "Sam", you: false, guest: true },
    amount: 140,
    paid: 60,
    payments: [],
    you: "sp_maya",
    ...over,
  });
  it("labels you and guests, says where, and shows progress", () => {
    const i = fromAccount(s());
    expect(whoLine(i)).toBe("You pay Sam (guest)");
    expect(subLine(i)).toBe("Friday Night, Nov 29 · 60 paid, 80 left");
    expect(subLine(fromAccount(s({ paid: 0 })))).toBe("Friday Night, Nov 29");
    expect(i.canRecord).toBe(true);
  });
});

describe("L3's amount check (Record stays disabled until it passes)", () => {
  it("accepts a whole number from 1 to what's left", () => {
    expect(amountProblem("80", 80)).toBeNull();
    expect(amountProblem("1", 80)).toBeNull();
    expect(amountProblem("", 80)).toBe("");
    expect(amountProblem("120", 80)).toBe("That's more than the 80 left.");
    expect(amountProblem("0", 80)).toBe("Enter a whole number of chips, at least 1.");
    expect(amountProblem("2.5", 80)).toBe("Enter a whole number of chips, at least 1.");
    expect(amountProblem("-3", 80)).toBe("Enter a whole number of chips, at least 1.");
  });
});
