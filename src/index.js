import http from "node:http";
import app from "./app.js";
import { initWs } from "./ws.js";
import { startCleanup } from "./cleanup.js";

const PORT = Number(process.env.PORT) || 8080;
const server = http.createServer(app);

initWs(server);
startCleanup();

server.listen(PORT, () => {
  console.log(`[omega] listening on :${PORT}`);
});

function shutdown(signal) {
  console.log(`[omega] ${signal} received, shutting down`);
  server.close(() => {
    console.log("[omega] http closed");
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
