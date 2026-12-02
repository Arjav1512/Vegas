import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "@vegas/protocol";

describe("web package", () => {
  it("resolves the shared protocol package", () => {
    expect(PROTOCOL_VERSION).toBeGreaterThan(0);
  });
});
