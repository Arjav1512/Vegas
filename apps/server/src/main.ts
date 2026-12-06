/** Production entry point. Always uses the platform CSPRNG; there is no way to inject a test RNG here (security.md §5.9). */
import { createApp } from "./app";
import { lanAddresses } from "./net";
import { parseEventKey } from "./persist/crypto";
import { connect, EventKeyMismatchError, PostgresStore } from "./persist/postgres";
import type { LoadedTable, Store } from "./persist/store";
import { cryptoRng } from "./rng";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "0.0.0.0";
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);

// The end-to-end test server (Playwright, many browser contexts on one address) may raise the per-IP limits.
// Only an explicit environment variable does this; the defaults stay at security.md §6.
const e2eLimit = Number(process.env.VEGAS_E2E_RATE_LIMIT ?? 0);
const limits = e2eLimit > 0 ? { createPerMinute: e2eLimit, joinPerMinute: e2eLimit } : {};

// The end-to-end test server may also lengthen the pause between hands, so post-hand steps (show cards, rabbit hunt)
// fit on a slow CI machine. Only an explicit environment variable does this; the default stays 5 s.
const e2eBetween = Number(process.env.VEGAS_E2E_BETWEEN_HANDS_SEC ?? 0);

// Durable storage (ADR 0005): Supabase Postgres when DATABASE_URL is set, which then requires EVENT_KEY (the key
// for private card data). Without DATABASE_URL everything stays in memory, as in local development. Neither value
// is ever logged.
let store: Store | undefined;
let restore: readonly LoadedTable[] = [];
if (process.env.DATABASE_URL) {
  const key = parseEventKey(process.env.EVENT_KEY);
  store = new PostgresStore(connect(process.env.DATABASE_URL), key);
  try {
    restore = await store.loadOpen(Date.now());
  } catch (err) {
    // A wrong key, or a database that cannot be reached: stop here rather than run without the stored tables.
    console.error(`[vegas] could not load stored tables: ${err instanceof EventKeyMismatchError ? err.message : `database error (${(err as { code?: string }).code ?? "unknown"})`}`);
    process.exit(1);
  }
  console.log(`[vegas] storage: Postgres (${restore.length} table(s) to restore)`);
} else {
  console.log("[vegas] storage: in memory (set DATABASE_URL and EVENT_KEY to keep tables across restarts)");
}

const app = createApp({ rng: cryptoRng(), logger: (line) => console.log(line), limits, ...(e2eBetween > 0 ? { betweenHandsSec: e2eBetween } : {}), ...(store ? { store, restore } : {}) });

app.server.listen(PORT, HOST, () => {
  console.log(`[vegas] game server on http://localhost:${PORT} (API + WebSocket)`);
  console.log(`[vegas] open the app at   http://localhost:${WEB_PORT}`);
  for (const ip of lanAddresses()) console.log(`[vegas] from a phone on your Wi-Fi: http://${ip}:${WEB_PORT}`);
});

const shutdown = () => void app.close().then(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
