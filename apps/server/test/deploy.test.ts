// Deployment behaviour (P2, docs/deployment.md): cross-origin rules for the API and the WebSocket (decision D5),
// the client IP behind Render's proxy, a starting server that waits for its tables, and a retiring server.
import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { clientIp } from "../src/app";
import type { LoadedTable } from "../src/persist/store";
import { createTable, startServer, TABLE, TestClient, type TestServer } from "./helpers";

const APP = "https://vegas.vercel.app";
const servers: TestServer[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

async function boot(opts: Parameters<typeof startServer>[1] = {}): Promise<TestServer> {
  const srv = await startServer(seededRng(3), opts);
  servers.push(srv);
  return srv;
}

const createFrom = (base: string, origin?: string) =>
  fetch(`${base}/api/tables`, { method: "POST", headers: { "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify(TABLE) });

/** Resolves with the HTTP status of a refused upgrade, or "open". */
function upgrade(port: number, origin?: string): Promise<number | "open"> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, origin ? { origin } : {});
    ws.once("open", () => {
      ws.close();
      resolve("open");
    });
    ws.once("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
    ws.once("error", reject);
  });
}

describe("cross-origin (ALLOWED_ORIGINS)", () => {
  it("the web app's origin may call the API, with CORS headers and a preflight", async () => {
    const srv = await boot({ deps: { allowedOrigins: [APP] } });
    const pre = await fetch(`${srv.base}/api/tables`, { method: "OPTIONS", headers: { origin: APP, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe(APP);
    expect(pre.headers.get("access-control-allow-headers")).toBe("content-type, authorization");
    expect(pre.headers.get("vary")).toBe("Origin");
    const res = await createFrom(srv.base, APP);
    expect(res.status).toBe(201);
    expect(res.headers.get("access-control-allow-origin")).toBe(APP);
  });

  it("any other site is refused before anything happens, including a Vercel preview", async () => {
    const srv = await boot({ deps: { allowedOrigins: [APP] } });
    for (const origin of ["https://evil.example", "https://vegas-git-feature-arjav.vercel.app", "null"]) {
      const res = await createFrom(srv.base, origin);
      expect(res.status).toBe(403);
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN_ORIGIN");
      const pre = await fetch(`${srv.base}/api/tables`, { method: "OPTIONS", headers: { origin } });
      expect(pre.status).toBe(403);
    }
  });

  it("requests without an Origin (not from a browser page: health checks, tools) are served", async () => {
    const srv = await boot({ deps: { allowedOrigins: [APP] } });
    expect((await fetch(`${srv.base}/api/health`)).status).toBe(200);
    expect((await createFrom(srv.base)).status).toBe(201);
  });

  it("the WebSocket checks the Origin too (browsers do not apply CORS to sockets)", async () => {
    const srv = await boot({ deps: { allowedOrigins: [APP] } });
    expect(await upgrade(srv.port, "https://evil.example")).toBe(403);
    expect(await upgrade(srv.port, APP)).toBe("open");
    expect(await upgrade(srv.port)).toBe("open");
  });

  it("development (no list): every origin works and no CORS headers are sent", async () => {
    const srv = await boot();
    const res = await createFrom(srv.base, "http://192.168.1.20:5173");
    expect(res.status).toBe(201);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(await upgrade(srv.port, "http://192.168.1.20:5173")).toBe("open");
  });
});

describe("client IP behind a proxy (TRUST_PROXY)", () => {
  const req = (xff: string | undefined, socket = "10.0.0.9") => ({ headers: xff === undefined ? {} : { "x-forwarded-for": xff }, socket: { remoteAddress: socket } }) as unknown as IncomingMessage;

  it("takes the address the trusted proxy appended, not what the client wrote", () => {
    expect(clientIp(req("203.0.113.7"), 1)).toBe("203.0.113.7");
    expect(clientIp(req("6.6.6.6, 203.0.113.7"), 1)).toBe("203.0.113.7"); // spoofed first entry ignored
    expect(clientIp(req("6.6.6.6, 203.0.113.7, 198.51.100.1"), 2)).toBe("203.0.113.7");
    expect(clientIp(req("203.0.113.7"), 0)).toBe("10.0.0.9");
    expect(clientIp(req(undefined), 1)).toBe("10.0.0.9");
    expect(clientIp(req(""), 1)).toBe("10.0.0.9");
  });

  it("per-IP limits apply per player, not to the proxy as a whole", async () => {
    const srv = await boot({ deps: { trustProxy: 1, limits: { createPerMinute: 1 } } });
    const from = (ip: string) => fetch(`${srv.base}/api/tables`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(TABLE) });
    expect((await from("203.0.113.7")).status).toBe(201);
    expect((await from("203.0.113.7")).status).toBe(429);
    expect((await from("203.0.113.8")).status).toBe(201);
    expect((await from("1.2.3.4, 203.0.113.7")).status).toBe(429); // a spoofed prefix does not buy a new bucket
  });
});

describe("a starting server (restore still loading)", () => {
  it("answers health checks at once, asks for a handover on the first player request, and serves once loaded", async () => {
    let finish!: (t: readonly LoadedTable[]) => void;
    const restore = new Promise<readonly LoadedTable[]>((r) => (finish = r));
    let demands = 0;
    const srv = await boot({ restore, deps: { onDemand: () => demands++ } });
    expect((await fetch(`${srv.base}/api/health`)).status).toBe(200);
    expect(demands).toBe(0); // health checks (Render's included) do not count as players
    const pending = createFrom(srv.base);
    await new Promise((r) => setTimeout(r, 30));
    expect(demands).toBe(1);
    let done = false;
    void pending.then(() => (done = true));
    await new Promise((r) => setTimeout(r, 30));
    expect(done).toBe(false); // waits for the tables
    finish([]);
    expect((await pending).status).toBe(201);
    await createFrom(srv.base);
    expect(demands).toBe(1); // asked once
  });

  it("a socket's HELLO waits for the tables too, instead of calling the seat link invalid", async () => {
    let finish!: (t: readonly LoadedTable[]) => void;
    const restore = new Promise<readonly LoadedTable[]>((r) => (finish = r));
    const first = await boot();
    const t = await createTable(first.base);
    const srv = await boot({ restore, deps: { onDemand: () => setTimeout(() => finish([]), 50) } });
    const c = await TestClient.open(srv.port);
    c.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: t.hostToken });
    await c.until(() => c.frames.some((f) => f.type === "ERROR") || c.closed, "a reply after loading");
    // This server has no such table (nothing was restored), so now, and only now, the link is refused.
    expect(c.frames.some((f) => f.type === "ERROR" && f.code === "UNAUTHENTICATED")).toBe(true);
  });
});

describe("a server whose tables cannot be put back", () => {
  it("reports it through app.ready (main.ts stops the process) and never serves players", async () => {
    const restore = Promise.reject(new Error("bad snapshot"));
    restore.catch(() => undefined);
    const srv = await boot({ restore });
    await expect(srv.app.ready).rejects.toThrow("bad snapshot");
    expect((await createFrom(srv.base)).status).toBe(503);
  });
});

describe("a retiring server (a newer one is taking over)", () => {
  it("closes every socket with 'service restart', then answers 503 to everything", async () => {
    const srv = await boot();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    let code = 0;
    host.ws.once("close", (c) => (code = c));
    await srv.app.retire();
    await host.until(() => host.closed, "closed");
    expect(code).toBe(1012);
    const health = await fetch(`${srv.base}/api/health`);
    expect(health.status).toBe(503);
    expect(health.headers.get("retry-after")).toBe("2");
    expect((await createFrom(srv.base)).status).toBe(503);
    expect(await upgrade(srv.port)).toBe(503);
  });
});
