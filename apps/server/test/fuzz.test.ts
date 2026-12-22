// The server keeps answering, and raises no uncaught exception, under malformed HTTP requests and WebSocket upgrades.
// A trap records any uncaught exception/rejection during each case so the assertion is deterministic and local to
// the test.
import net from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { startServer, type TestServer } from "./helpers";

const servers: TestServer[] = [];
const uncaught: unknown[] = [];
const record = (e: unknown) => uncaught.push(e);

beforeEach(() => {
  uncaught.length = 0;
  process.on("uncaughtException", record);
  process.on("unhandledRejection", record);
});
afterEach(async () => {
  process.off("uncaughtException", record);
  process.off("unhandledRejection", record);
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

async function boot(deps: Record<string, unknown> = {}): Promise<TestServer> {
  const s = await startServer(seededRng(3), { deps });
  servers.push(s);
  return s;
}
const health = async (base: string) => (await fetch(`${base}/api/health`)).status;

/** Opens a raw socket, writes exactly `raw`, optionally resets mid-flight, and resolves with the first response line. */
function raw(port: number, bytes: string, reset = false): Promise<string> {
  return new Promise((resolve) => {
    let out = "";
    const s = net.connect(port, "127.0.0.1", () => {
      s.write(bytes);
      if (reset) setImmediate(() => (s.resetAndDestroy ? s.resetAndDestroy() : s.destroy()));
    });
    s.on("data", (d) => (out += d.toString()));
    s.on("error", () => {}); // a reset from either side must not fault the client either
    s.on("close", () => resolve(out.split("\r\n")[0] ?? ""));
    setTimeout(() => {
      s.destroy();
      resolve(out.split("\r\n")[0] ?? "");
    }, 250);
  });
}
const upgrade = (target: string, extra = "") =>
  `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n${extra}\r\n`;

describe("malformed WebSocket upgrades", () => {
  it("closes an unparseable upgrade target and keeps serving", async () => {
    const srv = await boot();
    for (const target of ["//", "//x:99999/ws", "//[/ws", "/ws?x=%", "http://#", "@", " "]) {
      await raw(srv.port, upgrade(target));
      expect(await health(srv.base)).toBe(200); // still answering after each
    }
    expect(uncaught).toEqual([]); // no error escaped to the process
  });

  it("keeps serving when a client resets mid-upgrade, including during an origin rejection", async () => {
    const srv = await boot({ allowedOrigins: ["https://ok.example"] });
    for (let i = 0; i < 5; i++) await raw(srv.port, upgrade("/ws", "Origin: https://evil.example\r\n"), true); // reset during an origin rejection
    for (let i = 0; i < 5; i++) await raw(srv.port, upgrade("/ws", "Origin: https://ok.example\r\n"), true); // reset during an accepted upgrade
    expect(await health(srv.base)).toBe(200);
    expect(uncaught).toEqual([]);
  });

  it("rejects a disallowed origin and a non-/ws path, and keeps serving", async () => {
    const srv = await boot({ allowedOrigins: ["https://ok.example"] });
    expect(await raw(srv.port, upgrade("/ws", "Origin: https://evil.example\r\n"))).toContain("403");
    await raw(srv.port, upgrade("/not-ws"));
    expect(await health(srv.base)).toBe(200);
    expect(uncaught).toEqual([]);
  });
});

describe("malformed HTTP requests", () => {
  it("keeps serving under odd targets, bad methods, junk and non-JSON bodies", async () => {
    const srv = await boot();
    const reqs = [
      "GET /%/..%2f%2e HTTP/1.1\r\nHost: x\r\n\r\n",
      "GET // HTTP/1.1\r\nHost: x\r\n\r\n",
      `GET /${"a".repeat(9000)} HTTP/1.1\r\nHost: x\r\n\r\n`,
      "POST /api/tables HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 7\r\n\r\nnot{jso",
      "WIDGET /api/health HTTP/1.1\r\nHost: x\r\n\r\n",
      "GET /api/health HTTP/1.1\r\nHost: x\r\nContent-Length: 999999\r\n\r\n",
    ];
    for (const r of reqs) {
      await raw(srv.port, r);
      expect(await health(srv.base)).toBe(200);
    }
    // Malformed request lines that trip Node's own parser (clientError) also leave the server answering.
    await raw(srv.port, "GET\r\nHost: x\r\n\r\n");
    await raw(srv.port, "\x16\x03\x01\x00\xff garbage");
    expect(await health(srv.base)).toBe(200);
    expect(uncaught).toEqual([]);
  });
});
