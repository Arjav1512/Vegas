import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "../src/index";

describe("protocol package", () => {
  it("has a positive integer protocol version", () => {
    expect(Number.isInteger(PROTOCOL_VERSION) && PROTOCOL_VERSION > 0).toBe(true);
  });
});
