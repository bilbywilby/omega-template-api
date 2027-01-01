import http from "node:http";
import app from "./app.js";
import db from "./db.js";
import { initWs, closeWs } from "./ws.js";
import { startCleanup } from "./cleanup.js";

const PORT = Number(process.env.PORT) || 8080;
const server = http.createServer(app);
server.requestTimeout = 30_000;
server.headersTimeout = 35_000;
server.keepAliveTimeout = 5_000;

initWs(server);
startCleanup();

server.listen(PORT, () => {
  console.log(`[omega] listening on :${PORT}`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[omega] ${signal} received, shutting down`);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  try { await closeWs(); } catch (e) { console.error("[omega] ws close error", e); }
  await new Promise((resolve) => server.close(() => resolve()));
  try { db.close(); } catch (e) { console.error("[omega] db close error", e); }
  console.log("[omega] shutdown complete");
  process.exit(0);
}

process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT", () => { void shutdown("SIGINT"); });
process.on("unhandledRejection", (err) => { console.error("[omega] unhandledRejection", err); });
process.on("uncaughtException", (err) => { console.error("[omega] uncaughtException", err); void shutdown("uncaughtException"); });
