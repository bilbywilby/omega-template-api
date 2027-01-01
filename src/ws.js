import { WebSocketServer } from "ws";

let wss = null;

export function initWs(server) {
  wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket) => {
    socket.isAlive = true;
    socket.on("pong", () => { socket.isAlive = true; });
    socket.on("message", (data) => {
      try {
        const msg = JSON.parse(String(data));
        if (msg.type === "subscribe" && msg.projectId) {
          socket.projectId = Number(msg.projectId);
        }
      } catch {
        // ignore malformed messages
      }
    });
  });

  const interval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) { client.terminate(); continue; }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);
  wss.on("close", () => clearInterval(interval));
  return wss;
}

export function broadcast(projectId, type, payload) {
  if (!wss) return;
  const msg = JSON.stringify({ type, projectId: Number(projectId), ...payload });
  for (const client of wss.clients) {
    if (client.readyState !== 1) continue;
    if (client.projectId && client.projectId !== Number(projectId)) continue;
    client.send(msg);
  }
}
