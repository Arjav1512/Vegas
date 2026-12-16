// Capacity load generator (task 2): N tables × 9 scripted players at a human pace, plus spectators, against the
// server in the CPU- and memory-limited container. Steps add tables; each step warms up, then measures.
// Run by scripts/capacity/run.sh (from apps/server: pnpm exec tsx ../../scripts/capacity/load.mts). Results go to
// ./capacity-results.json. STEPS, WARM_MS and MEASURE_MS override the ladder; EDGE=1 runs as behind Render's edge.
import { createTable, joinTable, sit, TestClient } from "../../apps/server/test/helpers";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const PORT = 8899;
const BASE = `http://127.0.0.1:${PORT}`;
const STEPS = (process.env.STEPS ?? "1,5,10,15,20,25").split(",").map(Number);
const WARM_MS = Number(process.env.WARM_MS ?? 30_000);
const MEASURE_MS = Number(process.env.MEASURE_MS ?? 60_000);
const SPECTATORS = 2;
// EDGE=1: as behind Render's edge: no WebSocket compression (run.sh starts the server so), clients ask for D7's.
const EDGE = process.env.EDGE === "1";
const OPTS = { compress: EDGE };

interface Bot { c: TestClient; seat: number; busy: boolean }
const rtts: number[] = [];
let errors = 0;
let disconnects: number;
let actions = 0;
const allClients: TestClient[] = [];
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function drive(bot: Bot) {
  const tick = () => {
    const v = bot.c.latest;
    if (bot.c.closed) return;
    if (v && !bot.busy && v.turn && v.turn.seat === bot.seat && v.legal && v.hand?.status === "BETTING") {
      bot.busy = true;
      const hand = v.handNumber;
      setTimeout(async () => {
        const now = bot.c.latest;
        if (!now || now.handNumber !== hand || now.turn?.seat !== bot.seat || !now.legal) {
          bot.busy = false;
          return;
        }
        const l = now.legal;
        const roll = Math.random();
        let msg: { action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE"; amount?: number };
        if (l.canCheck) msg = roll < 0.85 || !l.raise ? { action: "CHECK" } : { action: "BET", amount: l.raise.min };
        else msg = roll < 0.65 ? { action: "CALL" } : roll < 0.95 || !l.raise ? { action: "FOLD" } : { action: "RAISE", amount: l.raise.min };
        const t0 = performance.now();
        try {
          const reply = await bot.c.intent({ type: "ACTION", handNumber: hand, ...msg } as never);
          rtts.push(performance.now() - t0);
          actions++;
          if (reply.type === "REJECT") errors++;
        } catch {
          errors++;
        }
        bot.busy = false;
      }, rand(1000, 4000)); // a person thinking: 1-4 s
    }
  };
  setInterval(tick, 200);
}

async function addTable(n: number) {
  const t = await createTable(BASE, { tableName: `Load ${n}`, hostNickname: "Host", minBuyIn: 100, maxSeats: 9 } as never);
  const host = await TestClient.connect(PORT, t.tableId, t.hostToken, OPTS);
  const players: TestClient[] = [host];
  for (let i = 1; i < 9; i++) players.push(await TestClient.connect(PORT, t.tableId, await joinTable(BASE, t.inviteToken, `P${n}x${i}`), OPTS));
  for (let i = 0; i < SPECTATORS; i++) allClients.push(await TestClient.connect(PORT, t.tableId, await joinTable(BASE, t.inviteToken, `S${n}x${i}`), OPTS));
  const bots: Bot[] = [];
  for (let i = 0; i < 9; i++) {
    await sit(players[i]!, i + 1, 1000, host);
    bots.push({ c: players[i]!, seat: i + 1, busy: false });
  }
  const seated = host.latest!.seats.filter((x) => x.player !== null).length;
  if (seated !== 9) console.log(`table ${n}: only ${seated} seated`);
  await host.intent({ type: "START" } as never);
  for (const b of bots) drive(b);
  allClients.push(...players);
}

function serverMetrics(since: number) {
  const out = execFileSync("docker", ["exec", "vegas-cap-srv", "sh", "-c", "grep -a CAPMETRICS /tmp/server.log"]).toString();
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l.slice(l.indexOf("{"))) as { t: number; cpu: number; rss: number; heap: number; p50: number; p99: number; max: number })
    .filter((m) => m.t >= since);
}
function dbLagMs(): number {
  const out = execFileSync("docker", ["exec", "vegas-cap-pg", "psql", "-U", "postgres", "-d", "vegas", "-tAc", "select coalesce(extract(epoch from (now() - max(occurred_at))) * 1000, 0) from vegas.events"]).toString().trim();
  return Number(out);
}
const pct = (a: number[], p: number) => {
  if (a.length === 0) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
};
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

const results: unknown[] = [];
let tables = 0;
for (const target of STEPS) {
  const t0 = Date.now();
  while (tables < target) {
    tables++;
    try {
      await addTable(tables);
    } catch (e) {
      console.log(`table ${tables}: setup failed: ${String(e).slice(0, 120)}`);
      errors++;
    }
  }
  const setupMs = Date.now() - t0;
  await new Promise((r) => setTimeout(r, WARM_MS));
  rtts.length = 0;
  errors = 0;
  actions = 0;
  const closedBefore = allClients.filter((c) => c.closed).length;
  const start = Date.now();
  const lags: number[] = [];
  while (Date.now() - start < MEASURE_MS) {
    await new Promise((r) => setTimeout(r, 5000));
    lags.push(dbLagMs());
  }
  const m = serverMetrics(start);
  disconnects = allClients.filter((c) => c.closed).length - closedBefore;
  const row = {
    tables,
    sockets: allClients.length,
    setupS: Math.round(setupMs / 100) / 10,
    actionsPerMin: Math.round((actions / MEASURE_MS) * 60_000),
    rttP50: Math.round(pct(rtts, 50)),
    rttP99: Math.round(pct(rtts, 99)),
    cpuAvg: Math.round(avg(m.map((x) => x.cpu)) * 1000) / 1000,
    cpuMax: Math.round(Math.max(...m.map((x) => x.cpu)) * 1000) / 1000,
    rssMB: Math.round(Math.max(...m.map((x) => x.rss)) / 1e6),
    heapMB: Math.round(Math.max(...m.map((x) => x.heap)) / 1e6),
    loopP50: Math.round(avg(m.map((x) => x.p50)) * 10) / 10,
    loopP99: Math.round(Math.max(...m.map((x) => x.p99)) * 10) / 10,
    dbLagP50: Math.round(pct(lags, 50)),
    dbLagMax: Math.round(Math.max(...lags)),
    errors,
    disconnects,
  };
  results.push(row);
  console.log(JSON.stringify(row));
  writeFileSync("./capacity-results.json", JSON.stringify(results, null, 1));
}
process.exit(0);
