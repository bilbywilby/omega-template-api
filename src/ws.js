import { WebSocketServer } from "ws";
import jwt from "jsonwebtoken";
import { inc } from "./metrics.js";

let wss = null;
const rooms = new Map(); // projectId -> Set<ws>

function roomFor(projectId) {
  const key = Number(projectId);
  if (!rooms.has(key)) rooms.set(key, new Set());
  return rooms.get(key);
}

function joinRoom(socket, projectId) {
  const key = Number(projectId);
  if (!Number.isInteger(key) || key < 1) return;
  leaveRoom(socket);
  socket.projectId = key;
  roomFor(key).add(socket);
}

function leaveRoom(socket) {
  if (!socket.projectId) return;
  const set = rooms.get(socket.projectId);
  if (set) {
    set.delete(socket);
    if (set.size === 0) rooms.delete(socket.projectId);
  }
  socket.projectId = undefined;
}

export function initWs(server) {
  wss = new WebSocketServer({ server, path: "/api/ws" });
  wss.on("connection", (socket, req) => {
    socket.isAlive = true;
    socket.on("pong", () => { socket.isAlive = true; });

    // Optional token auth via query param: /api/ws?token=...&project=...
    try {
      const url = new URL(req.url || "/", "http://localhost");
      const token = url.searchParams.get("token");
      const project = url.searchParams.get("project");
      if (token) {
        const secret = process.env.JWT_SECRET || "dev-secret-change-me";
        const opts = { issuer: process.env.JWT_ISSUER || "OmegaApi", audience: process.env.JWT_AUDIENCE || "OmegaClient" };
        socket.user = jwt.verify(token, secret, opts);
      }
      if (project) joinRoom(socket, project);
    } catch {
      // If token was provided but invalid, close with 4001. If no token, allow anonymous subscribe (backward compat).
      const url = new URL(req.url || "/", "http://localhost");
      if (url.searchParams.get("token")) {
        socket.close(4001, "Unauthorized");
        return;
      }
    }

    socket.on("message", (data) => {
      try {
        const msg = JSON.parse(String(data));
        if (msg.type === "subscribe" && msg.projectId) {
          joinRoom(socket, msg.projectId);
        }
        if (msg.type === "reauth" && msg.token) {
          try {
            const secret = process.env.JWT_SECRET || "dev-secret-change-me";
            const opts = { issuer: process.env.JWT_ISSUER || "OmegaApi", audience: process.env.JWT_AUDIENCE || "OmegaClient" };
            socket.user = jwt.verify(msg.token, secret, opts);
            inc("ws_reauths_total");
            socket.send(JSON.stringify({ type: "reauth_ok" }));
          } catch {
            inc("ws_reauth_failures_total");
            socket.send(JSON.stringify({ type: "reauth_rejected" }));
            socket.close(4002, "Reauth failed");
          }
        }
      } catch {
        // ignore malformed messages
      }
    });

    socket.on("close", () => leaveRoom(socket));
    socket.on("error", () => leaveRoom(socket));
  });

  const interval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) { client.terminate(); continue; }
      client.isAlive = false;
      try { client.ping(); } catch { client.terminate(); }
    }
  }, 30000);
  wss.on("close", () => clearInterval(interval));
  return wss;
}

export function broadcast(projectId, type, payload) {
  if (!wss) return;
  const msg = JSON.stringify({ type, event: type, projectId: Number(projectId), data: payload, ts: Date.now() });
  const set = rooms.get(Number(projectId));
  const targets = set && set.size > 0 ? set : wss.clients; // fallback for legacy clients
  for (const client of targets) {
    if (client.readyState !== 1) continue;
    if (client.bufferedAmount > 1024 * 1024) continue; // backpressure
    try { client.send(msg); } catch { /* ignore */ }
  }
}

export function closeWs() {
  return new Promise((resolve) => {
    if (!wss) return resolve();
    for (const client of wss.clients) {
      try { client.close(1001, "Server shutting down"); } catch { /* ignore */ }
    }
    wss.close(() => resolve());
    setTimeout(resolve, 5000).unref();
  });
}


export function getWsClientCount() {
  return wss ? wss.clients.size : 0;
}
