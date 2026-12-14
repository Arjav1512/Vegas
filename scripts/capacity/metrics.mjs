// Loaded with --import (capacity test only): every 5 s, one JSON line with CPU (share of one core), memory and
// event-loop delay. Not part of the app.
import { monitorEventLoopDelay } from "node:perf_hooks";
const h = monitorEventLoopDelay({ resolution: 10 });
h.enable();
let cpu = process.cpuUsage();
let at = process.hrtime.bigint();
setInterval(() => {
  const now = process.hrtime.bigint();
  const c = process.cpuUsage(cpu);
  const wall = Number(now - at) / 1000; // µs
  const m = process.memoryUsage();
  console.log("CAPMETRICS " + JSON.stringify({ t: Date.now(), cpu: (c.user + c.system) / wall, rss: m.rss, heap: m.heapUsed, p50: h.percentile(50) / 1e6, p99: h.percentile(99) / 1e6, max: h.max / 1e6 }));
  h.reset();
  cpu = process.cpuUsage();
  at = now;
}, 5000).unref();
