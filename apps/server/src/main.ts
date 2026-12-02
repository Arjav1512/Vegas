import { createServer } from "node:http";
import { ENGINE_VERSION } from "@vegas/engine";
import { PROTOCOL_VERSION } from "@vegas/protocol";
import { lanAddresses } from "./net";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "0.0.0.0";

const server = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/api/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, engineVersion: ENGINE_VERSION, protocolVersion: PROTOCOL_VERSION }));
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: { code: "NOT_FOUND", message: "Not found.", details: {} } }));
});

server.listen(PORT, HOST, () => {
  console.log(`[vegas] server listening on http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`[vegas] on your network:  http://${ip}:${PORT}`);
});
