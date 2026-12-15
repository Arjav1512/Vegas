// Snapshot deltas (D6): applying diffJson(a, b) to a gives b, for any JSON; unchanged parts keep their identity; the
// result survives a JSON round trip (the wire); an empty diff for equal values.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyDiff, diffJson } from "../src/index";

const json = fc.letrec((tie) => ({
  value: fc.oneof({ depthSize: "small" }, fc.constant(null), fc.boolean(), fc.integer(), fc.string({ maxLength: 6 }), tie("array"), tie("object")),
  array: fc.array(tie("value"), { maxLength: 4 }),
  object: fc.dictionary(fc.constantFrom("a", "b", "c", "seat", "cards", "turn"), tie("value"), { maxKeys: 5 }),
})).value;

describe("diffJson / applyDiff", () => {
  it("apply(a, diff(a, b)) equals b, also after the diff crosses the wire as JSON (5,000 pairs)", () => {
    fc.assert(
      fc.property(json, json, (a, b) => {
        const ops = JSON.parse(JSON.stringify(diffJson(a, b)));
        expect(applyDiff(a, ops)).toEqual(b);
      }),
      { numRuns: 5_000, seed: 41 },
    );
  });

  it("equal values give no operations; the base isn't changed", () => {
    fc.assert(
      fc.property(json, json, (a, b) => {
        expect(diffJson(a, JSON.parse(JSON.stringify(a)) as unknown)).toEqual([]);
        const before = JSON.stringify(a);
        applyDiff(a, diffJson(a, b));
        expect(JSON.stringify(a)).toBe(before);
      }),
      { numRuns: 2_000, seed: 42 },
    );
  });

  it("only the changed path is copied: untouched parts keep their identity", () => {
    const a = { seats: [{ seat: 1, stack: 100 }, { seat: 2, stack: 200 }], hand: { pot: 10 }, chat: ["hi"] };
    const b = { ...a, seats: [a.seats[0], { seat: 2, stack: 190 }], hand: { pot: 20 } };
    const ops = diffJson(a, b);
    expect(ops).toEqual([[["seats", 1, "stack"], 190], [["hand", "pot"], 20]]);
    const c = applyDiff(a, ops);
    expect(c.seats[0]).toBe(a.seats[0]);
    expect(c.chat).toBe(a.chat);
    expect(c).toEqual(b);
  });

  it("undefined is absent, as in JSON: a key that goes away is removed, one that appears is set", () => {
    expect(diffJson({ a: 1, b: undefined }, { a: 1 })).toEqual([]);
    expect(diffJson({ a: 1, b: 2 }, { a: 1, b: undefined })).toEqual([[["b"]]]);
    expect(applyDiff({ a: 1, b: 2 }, [[["b"]]])).toEqual({ a: 1 });
    expect(diffJson({ a: 1 }, { a: 1, fairness: { hand: 3 } })).toEqual([[["fairness"], { hand: 3 }]]);
  });
});
