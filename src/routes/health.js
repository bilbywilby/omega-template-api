import { Router } from "express";
import os from "node:os";
import db from "../db.js";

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
  const mem = process.memoryUsage();
  res.json({
    ok: true,
    uptime_s: Math.floor(process.uptime()),
    memory: { rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal },
    loadavg: os.loadavg(),
    pid: process.pid,
  });
});

export default r;
