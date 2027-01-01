import { Router } from "express";
import db from "../db.js";
import { getMetrics, renderPrometheus } from "../metrics.js";
import { getWsClientCount } from "../ws.js";

const r = Router();
const started = Date.now();

r.get("/health", (req, res) => {
  try {
    db.prepare("SELECT 1").get();
    res.json({ ok: true, ts: new Date().toISOString(), uptime_s: Math.floor((Date.now() - started) / 1000) });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

r.get("/ready", (req, res) => {
  try {
    db.prepare("SELECT 1").get();
    res.json({ ok: true });
  } catch (e) {
    res.status(503).json({ ok: false, error: e.message });
  }
});

r.get("/metrics", (req, res) => {
  const metrics = getMetrics({ wsClients: getWsClientCount() });
  const wantsJson = req.query.format === "json" || (req.headers.accept || "").includes("application/json");
  if (wantsJson) return res.json({ ok: true, ...metrics });
  res.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  res.send(renderPrometheus(metrics));
});

export default r;
