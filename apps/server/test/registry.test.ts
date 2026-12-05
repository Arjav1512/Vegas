// The pause between hands is 5 s; only the end-to-end test server (VEGAS_E2E_BETWEEN_HANDS_SEC) changes it.
import { describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { BETWEEN_HANDS_SEC, Registry } from "../src/registry";
import { InMemoryEventLog } from "../src/eventlog";
import { ManualTime, TABLE } from "./helpers";

function registry(betweenHandsSec?: number): Registry {
  const time = new ManualTime();
  const deps = { rng: seededRng(1), clock: time, timers: time, log: new InMemoryEventLog(), logger: () => undefined };
  return betweenHandsSec === undefined ? new Registry(deps) : new Registry(deps, betweenHandsSec);
}

describe("between-hands pause", () => {
  it("defaults to 5 seconds", () => {
    expect(BETWEEN_HANDS_SEC).toBe(5);
    expect(registry().createTable(TABLE).table.config.betweenHandsSec).toBe(5);
  });

  it("can be lengthened for the end-to-end test server", () => {
    expect(registry(9).createTable(TABLE).table.config.betweenHandsSec).toBe(9);
  });
});
