/** Production entry point. Always uses the platform CSPRNG; there is no way to inject a test RNG here (security.md §5.9). */
import { randomBytes } from "node:crypto";
import { createApp } from "./app";
import { supabaseVerifier } from "./auth";
import { loadConfig } from "./config";
import { lanAddresses } from "./net";
import { connect, EventKeyMismatchError } from "./persist/postgres";
import { MemoryStore } from "./persist/store";
import { startDurable } from "./persist/writer";
import { cryptoRng } from "./rng";

// Every setting is checked before anything starts; messages name variables, never values (docs/deployment.md).
const loaded = loadConfig(process.env);
if (!loaded.ok) {
  for (const e of loaded.errors) console.error(`[vegas] config: ${e}`);
  console.error("[vegas] not starting: fix the settings above (docs/deployment.md lists every variable).");
  process.exit(1);
}
const config = loaded.config;

// Process-level handlers for otherwise-unhandled errors: log only the error kind (never the message or stack, which
// could contain a card, seed or token, security.md §8.2) and keep the server running. Startup and lease failures
// still exit explicitly through fatal()/onLost below (process.exit, not a throw), so those remain unaffected.
process.on("uncaughtException", (err: unknown) => {
  const e = err as { name?: unknown; code?: unknown } | null;
  const kind = typeof e?.name === "string" ? e.name : "Error";
  console.error(`[vegas] uncaught ${kind}${typeof e?.code === "string" ? ` (${e.code})` : ""}; the server stays up`);
});
process.on("unhandledRejection", () => {
  console.error("[vegas] unhandled promise rejection; the server stays up");
});

// End-to-end runs: many browsers on one address, so the per-address limits are lifted with the rest.
const limits = config.e2eRateLimit ? { createPerMinute: config.e2eRateLimit, joinPerMinute: config.e2eRateLimit, socketsPerIp: config.e2eRateLimit } : {};
const common = {
  rng: cryptoRng(),
  logger: (line: string) => console.log(line),
  limits,
  allowedOrigins: config.allowedOrigins,
  trustProxy: config.trustProxy,
  clientIpHeader: config.clientIpHeader,
  // Accounts (RQ-82, RQ-83): tokens are checked against the Supabase project's public signing keys.
  verifier: config.supabaseUrl ? supabaseVerifier(config.supabaseUrl) : null,
  maxOpenTables: config.maxOpenTables,
  bandwidthPeriodStartDay: config.bandwidthPeriodStartDay ?? 1,
  // Verifiable shuffle (docs/verifiable-shuffle.md): off unless FAIRNESS=on.
  ...(config.fairness ? { fairness: { seed: () => randomBytes(32) } } : {}),
  ...(config.e2eBetweenHandsSec ? { betweenHandsSec: config.e2eBetweenHandsSec } : {}),
  ...(config.e2eNoWsDeflate ? { wsDeflate: false } : {}),
};

/** Stops the process when the stored tables cannot be loaded: never run without them. */
function fatal(err: unknown): never {
  const code = (err as { code?: unknown } | null)?.code;
  const reason = err instanceof EventKeyMismatchError ? err.message : typeof code === "string" ? `database error (${code})` : "a stored table could not be put back";
  console.error(`[vegas] could not load stored tables: ${reason}`);
  process.exit(1);
}

if (config.production && config.bandwidthPeriodStartDay === null) {
  console.log("[vegas] bandwidth: BANDWIDTH_PERIOD_START_DAY is not set; counting from the 1st of each month (set it to Render's billing day)");
}
console.log(config.supabaseUrl ? "[vegas] accounts: on (Supabase Auth); only signed-in accounts can create tables" : "[vegas] accounts: off (set SUPABASE_URL to turn them on); guests can create tables");

let shutdown: () => Promise<void>;

if (config.databaseUrl && config.eventKey) {
  // Durable storage (ADR 0005) with one writer at a time (persist/writer.ts): this server answers health checks at
  // once, so Render can switch traffic to it, and loads the tables only once it holds the lease. Neither the
  // connection string nor the key is ever logged.
  const durable = startDurable(connect(config.databaseUrl), config.eventKey, {
    logger: common.logger,
    takeover: config.production,
    // Another server holds the lease: this one has been replaced, and its writes already fail (the fence).
    onLost: () => process.exit(1),
  });
  const app = createApp({ ...common, store: durable.store, restore: durable.restore, onDemand: durable.onDemand });
  // Loading or putting back the stored tables failed: stop rather than answer "restarting" forever.
  app.ready.catch((err: unknown) => {
    if (!stopping) fatal(err); // stopped while waiting for the lease: nothing to report
  });
  durable.attach(app);
  listen(app.server);
  shutdown = () => durable.shutdown();
} else {
  console.log("[vegas] storage: in memory (set DATABASE_URL and EVENT_KEY to keep tables across restarts)");
  // The same write path as production, into memory: the lifetime ledger (P4) reads its rows from here. Nothing
  // survives a restart.
  const app = createApp({ ...common, store: new MemoryStore() });
  listen(app.server);
  shutdown = () => app.close();
}

function listen(server: ReturnType<typeof createApp>["server"]): void {
  server.listen(config.port, config.host, () => {
    if (config.production) {
      console.log(`[vegas] game server listening on port ${config.port} (production)`);
      return;
    }
    console.log(`[vegas] game server on http://localhost:${config.port} (API + WebSocket)`);
    console.log(`[vegas] open the app at   http://localhost:${config.webPort}`);
    for (const ip of lanAddresses()) console.log(`[vegas] from a phone on your Wi-Fi: http://${ip}:${config.webPort}`);
  });
}

// Render sends SIGTERM on every redeploy and spin-down: store what is queued, let go of the lease, then exit.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  void shutdown().then(
    () => process.exit(0),
    () => process.exit(1),
  );
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
