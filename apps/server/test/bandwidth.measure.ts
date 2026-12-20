/**
 * Bandwidth measurement (owner, 2026-12-09; docs/deploy-checklist.md "Bandwidth"). Not a test: run it with
 *   pnpm --filter @vegas/server exec tsx test/bandwidth.measure.ts
 *
 * A 9-player NLH 1/2 table plays 60 hands over real HTTP and WebSocket against the in-memory server, the players
 * acting at random (seeded) like a loose home game: some folds, calls and raises, some showdowns. Every byte the
 * server writes to each player's socket is counted (WebSocket frames included, TLS not), with the server's real
 * compression on (permessage-deflate without context takeover, docs/security.md §3.4; the ws client negotiates it
 * as browsers do). For comparison, the same message stream is also compressed offline the two ways RFC 7692
 * allows (one stream per connection, and each message alone) against its uncompressed size. Time doesn't pass for
 * real here (manual clock), so the per-hour figures add the server's WebSocket pings (one every 30 s, 2 bytes) on
 * top of the 60 hands.
 */
import { constants, createDeflateRaw, deflateRawSync, type DeflateRaw } from "node:zlib";
import { connect, type Socket } from "node:net";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { actorReady, createTable, joinTable, sit, startServer, sync, TestClient } from "./helpers";

const PLAYERS = 9;
const HANDS = 60;
const random = seededRng(2026);
const r = () => random.nextUint32() / 0x1_0000_0000;

/** permessage-deflate as the server would send it: compressed size of each message on one stream. */
class Deflate {
  private z: DeflateRaw = createDeflateRaw({ windowBits: 15, memLevel: 8 });
  total = 0;
  /** The same messages compressed one by one (no context takeover: nothing carried from message to message). */
  alone = 0;
  private queue: Promise<void> = Promise.resolve();
  /** Messages are compressed one at a time, in order, as the connection would. */
  push(msg: Buffer): Promise<void> {
    this.queue = this.queue.then(() => this.one(msg));
    return this.queue;
  }
  done(): Promise<void> {
    return this.queue;
  }
  private async one(msg: Buffer): Promise<void> {
    if (msg.length < 1024) {
      this.total += msg.length + frameHeader(msg.length);
      this.alone += msg.length + frameHeader(msg.length);
      return;
    }
    const single = deflateRawSync(msg).length;
    this.alone += single + frameHeader(single);
    const out: Buffer[] = [];
    const onData = (b: Buffer) => out.push(b);
    this.z.on("data", onData);
    this.z.write(msg);
    await new Promise<void>((resolve) => this.z.flush(constants.Z_SYNC_FLUSH, () => resolve()));
    this.z.off("data", onData);
    const n = Buffer.concat(out).length - 4;
    this.total += n + frameHeader(n);
  }
}
const frameHeader = (n: number) => (n < 126 ? 2 : n < 65_536 ? 4 : 10);

// BW_MODE: "local" (default: WebSocket compression negotiated, as on a laptop), "edge" (none, as behind Render's edge:
// production before D7), "edge-d7" (none, and the clients ask for the server's own compression: production with D7).
const MODE = process.env.BW_MODE ?? "local";
const EDGE = MODE === "edge" || MODE === "edge-d7";
const APP_COMPRESS = MODE === "edge-d7";
/** Hands with their pauses, as in production (BW_PACING=off: without, to see what the pauses cost). */
const PACING = process.env.BW_PACING !== "off";

async function main() {
  console.log(`mode: ${MODE}`);
  const srv = await startServer(seededRng(9), { deps: { pacing: PACING, ...(EDGE ? { wsDeflate: false } : {}) } });
  const t = await createTable(srv.base, { maxSeats: 9, minBuyIn: 40 });
  const tokens = [t.hostToken];
  for (let i = 1; i < PLAYERS; i++) tokens.push(await joinTable(srv.base, t.inviteToken, `P${i + 1}`));
  const clients: TestClient[] = [];
  const wire: number[] = [];
  const payload: number[] = [];
  const deflate: Deflate[] = [];
  for (const [i, token] of tokens.entries()) {
    const c = await TestClient.open(srv.port, EDGE);
    const socket = (c.ws as unknown as { _socket: Socket })._socket;
    wire[i] = 0;
    payload[i] = 0;
    deflate[i] = new Deflate();
    socket.on("data", (b: Buffer) => (wire[i]! += b.length));
    c.ws.on("message", (d: Buffer) => {
      payload[i]! += d.length;
      void deflate[i]!.push(Buffer.from(d));
    });
    c.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: token, ...(APP_COMPRESS ? { compress: true } : {}) });
    await c.until(() => c.latest !== null, "first snapshot");
    c.name = i === 0 ? "Host" : `P${i + 1}`;
    clients.push(c);
  }
  const host = clients[0]!;
  for (const [i, c] of clients.entries()) await sit(c, i + 1, 1000, host);
  await host.intent({ type: "START" });
  const startWire = [...wire];

  let actions = 0;
  let showdowns = 0;
  for (let hand = 1; hand <= HANDS; hand++) {
    await host.until(() => host.latest!.handNumber === hand && host.latest!.hand?.status !== "POST_HAND", `hand ${hand}`, 10_000);
    for (;;) {
      await sync(clients);
      const status = host.latest!.hand?.status;
      if (!status || status === "POST_HAND") break;
      if (host.latest!.hand!.toAct === null) {
        srv.time.advance(srv.time.untilNext()); // the table rests: on an action, a street of an all-in, the showdown
        continue;
      }
      const a = await actorReady(clients);
      const legal = a.latest!.legal!;
      // A loose-passive home game: about a third of hands played before the flop, few raises.
      const x = r();
      const preflop = (host.latest!.hand!.boards[0]?.length ?? 0) === 0;
      const fold = preflop ? 0.62 : 0.45;
      if (legal.canCheck) await (x < 0.75 || !legal.raise ? a.act("CHECK") : a.act(legal.raise.kind, legal.raise.min));
      else if (x < fold) await a.act("FOLD");
      else if (x < 0.93 || !legal.raise) await a.act("CALL");
      else await a.act(legal.raise.kind, legal.raise.min);
      actions++;
    }
    if (host.latest!.hand?.result?.endedBy === "SHOWDOWN") showdowns++;
    // Rebuy anyone short, as a home game would, then the pause between hands.
    for (const c of clients) {
      const me = c.latest!.seats.find((s) => s.seat === c.seat);
      if (me?.player && me.player.stack < 200) await c.intent({ type: "REBUY", amount: 1000 }).catch(() => undefined);
    }
    srv.time.advance(20_000);
  }
  await sync(clients);
  await new Promise((res) => setTimeout(res, 200));
  await Promise.all(deflate.map((d) => d.done()));

  const kb = (n: number) => (n / 1024).toFixed(1);
  const played = wire.map((w, i) => w - startWire[i]!);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const pingsPerHour = (3600 / 30) * 2;
  const perHour = avg(played) + pingsPerHour;
  const ratio = avg(deflate.map((d) => d.total)) / avg(payload);
  console.log(JSON.stringify({ players: PLAYERS, hands: HANDS, actions, showdowns }, null, 0));
  console.log(`joining (HTTP not counted; socket from HELLO to seated and started): ${kb(avg(startWire))} KiB per player`);
  console.log(`60 hands: ${kb(avg(played))} KiB per player on the wire, compressed as the server sends it (min ${kb(Math.min(...played))}, max ${kb(Math.max(...played))})`);
  console.log(`per hand: ${kb(avg(played) / HANDS)} KiB per player; messages ${clients[0]!.frames.length} to the host in all`);
  console.log(`per player-hour: ${kb(perHour)} KiB = ${(perHour / 1024 / 1024).toFixed(2)} MiB (incl. pings)`);
  console.log(`uncompressed, the same messages would be ${kb(avg(payload))} KiB per player`);
  console.log(`offline, with context takeover: ${kb(avg(deflate.map((d) => d.total)))} KiB, ${(100 * (1 - ratio)).toFixed(0)}% smaller`);
  const aloneRatio = avg(deflate.map((d) => d.alone)) / avg(payload);
  console.log(`offline, without context takeover (what the server does): ${kb(avg(deflate.map((d) => d.alone)))} KiB, ${(100 * (1 - aloneRatio)).toFixed(0)}% smaller`);
  console.log(`biggest message: ${kb(Math.max(...clients[0]!.frames.map((f) => JSON.stringify(f).length)))} KiB; snapshots ${clients[0]!.frames.filter((f) => f.type === "SNAPSHOT").length} of ${clients[0]!.frames.length} messages`);
  // A landing-page visit: the page itself comes from Vercel; the only request to this server is one health check
  // (Landing.tsx wakes a sleeping server). Counted on the wire, response headers included.
  const health = await new Promise<number>((resolve) => {
    let n = 0;
    const sock = connect(srv.port, "127.0.0.1", () => sock.end(`GET /api/health HTTP/1.1\r\nHost: x\r\nOrigin: https://vegas-web-pi.vercel.app\r\nConnection: close\r\n\r\n`));
    sock.on("data", (b: Buffer) => (n += b.length));
    sock.on("close", () => resolve(n));
  });
  if (APP_COMPRESS) console.log(`D7: ${clients[0]!.binaryFrames} of ${clients[0]!.frames.length} messages to the host came compressed; with a card: ${clients.reduce((n, c) => n + c.binaryFramesWithCards, 0)}`);
  console.log(`landing-page visit: ${health} bytes from the game server (one /api/health)`);
  for (const c of clients) await c.close();
  await srv.close();
}

await main();
