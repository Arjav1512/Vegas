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

// What Render's public edge (Cloudflare) adds to a request, as measured on 2026-12-16 (docs/security.md §8.1): both
// client headers hold the player's address, and the last X-Forwarded-For entry is a machine inside Render.
const edge = (ip: string, forged = "") => ({ "cf-connecting-ip": ip, "true-client-ip": ip, "x-forwarded-for": `${forged}${ip}, 172.69.1.1, 10.28.0.1` });

describe("client IP behind Render's edge (TRUST_PROXY)", () => {
  const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.0.0.9" } }) as unknown as IncomingMessage;

  it("falls back to true-client-ip, never to an X-Forwarded-For entry", () => {
    expect(clientIp(req(edge("203.0.113.7")), 1, "cf-connecting-ip")).toBe("203.0.113.7");
    // CLIENT_IP_HEADER not set, or its header missing: the other header the edge sets.
    expect(clientIp(req(edge("203.0.113.7")), 1)).toBe("203.0.113.7");
    expect(clientIp(req({ "true-client-ip": "203.0.113.7", "x-forwarded-for": "6.6.6.6, 10.28.0.1" }), 1, "cf-connecting-ip")).toBe("203.0.113.7");
    // Neither: the connection itself. The entries are the client's own words or a machine inside Render.
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 10.28.0.1" }), 1, "cf-connecting-ip")).toBe("10.0.0.9");
    expect(clientIp(req({}), 1)).toBe("10.0.0.9");
  });

  it("trusts no header when no proxy is configured", () => {
    expect(clientIp(req(edge("203.0.113.7")), 0)).toBe("10.0.0.9");
  });

  it("per-IP limits apply per player, not to the proxy as a whole, even without CLIENT_IP_HEADER", async () => {
    const srv = await boot({ deps: { trustProxy: 1, limits: { createPerMinute: 1 } } });
    const from = (headers: Record<string, string>) => fetch(`${srv.base}/api/tables`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(TABLE) });
    expect((await from(edge("203.0.113.7"))).status).toBe(201);
    expect((await from(edge("203.0.113.7"))).status).toBe(429);
    expect((await from(edge("203.0.113.8"))).status).toBe(201);
    expect((await from(edge("203.0.113.7", "1.2.3.4, "))).status).toBe(429); // a spoofed prefix does not buy a new bucket
  });
});

describe("the address-header log line (SEC-02)", () => {
  const PROXIED = { trustProxy: 1, clientIpHeader: "cf-connecting-ip" };
  const openSocket = (port: number, headers: Record<string, string> = {}) =>
    new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
      ws.once("open", () => {
        ws.close();
        resolve();
      });
      ws.once("error", reject);
    });

  it("is written once for HTTP and once for WebSocket, and only for requests through the public edge", async () => {
    const lines: string[] = [];
    const srv = await boot({ deps: { ...PROXIED, logger: (l) => lines.push(l) } });
    const logged = () => lines.filter((l) => l.includes("client address headers"));
    await fetch(`${srv.base}/`, { method: "HEAD" }); // Render's port check at startup: no proxy headers
    await fetch(`${srv.base}/api/health`);
    await openSocket(srv.port);
    expect(logged()).toEqual([]);

    await fetch(`${srv.base}/api/health`, { headers: edge("203.0.113.7") }); // the uptime monitor is enough
    await fetch(`${srv.base}/api/health`, { headers: edge("203.0.113.8") });
    await openSocket(srv.port, edge("203.0.113.7"));
    await openSocket(srv.port, edge("203.0.113.8"));
    expect(logged()).toEqual([
      "[vegas] client address headers (HTTP): cf-connecting-ip, true-client-ip, x-forwarded-for (3 entries); per-IP limits use cf-connecting-ip",
      "[vegas] client address headers (WebSocket): cf-connecting-ip, true-client-ip, x-forwarded-for (3 entries); per-IP limits use cf-connecting-ip",
    ]);
    expect(logged().join()).not.toMatch(/\d+\.\d+\.\d+\.\d+/); // names only, never an address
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

  it("an internal request (Render's port check) never triggers the handover; a player's does, over HTTP or WebSocket", async () => {
    for (const via of ["http", "ws"] as const) {
      let finish!: (t: readonly LoadedTable[]) => void;
      const restore = new Promise<readonly LoadedTable[]>((r) => (finish = r));
      let demands = 0;
      const srv = await boot({ restore, deps: { trustProxy: 1, clientIpHeader: "cf-connecting-ip", onDemand: () => demands++ } });
      // Answered at once, while the tables are still loading: a port check that hangs could fail the deploy.
      expect((await fetch(`${srv.base}/`, { method: "HEAD", signal: AbortSignal.timeout(2000) })).status).toBe(404);
      const internal = fetch(`${srv.base}/api/invites/${"x".repeat(22)}`);
      await upgrade(srv.port);
      await new Promise((r) => setTimeout(r, 30));
      expect(demands).toBe(0);

      let player: Promise<unknown>;
      if (via === "http") player = fetch(`${srv.base}/api/invites/${"x".repeat(22)}`, { headers: edge("203.0.113.7") });
      else {
        const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`, { headers: edge("203.0.113.7") });
        player = new Promise((resolve, reject) => {
          ws.once("open", () => {
            ws.close();
            resolve(undefined);
          });
          ws.once("error", reject);
        });
      }
      await new Promise((r) => setTimeout(r, 60));
      expect(demands).toBe(1);
      finish([]);
      await Promise.all([internal, player]);
      expect(demands).toBe(1);
    }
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
