/** Production entry point. Always uses the platform CSPRNG; there is no way to inject a test RNG here (security.md §5.9). */
import { createApp } from "./app";
import { lanAddresses } from "./net";
import { cryptoRng } from "./rng";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "0.0.0.0";
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);

const app = createApp({ rng: cryptoRng(), logger: (line) => console.log(line) });

app.server.listen(PORT, HOST, () => {
  console.log(`[vegas] game server on http://localhost:${PORT} (API + WebSocket)`);
  console.log(`[vegas] open the app at   http://localhost:${WEB_PORT}`);
  for (const ip of lanAddresses()) console.log(`[vegas] from a phone on your Wi-Fi: http://${ip}:${WEB_PORT}`);
});

const shutdown = () => void app.close().then(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
