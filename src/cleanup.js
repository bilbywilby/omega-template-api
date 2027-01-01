import db from "./db.js";
import { deleteFile, listFiles, exists } from "./storage.js";
import { inc } from "./metrics.js";
import fs from "node:fs/promises";
import path from "node:path";

function driver() { return process.env.STORAGE_DRIVER || "fs"; }
function intervalMs() { return Number(process.env.CLEANUP_INTERVAL_MS) || 3600_000; }
function graceMs() { return Number(process.env.CLEANUP_GRACE_MS) || 5 * 60 * 1000; }
function root() { return path.resolve(process.env.STORAGE_ROOT || "./storage"); }

export function startCleanup() {
  const INTERVAL = intervalMs();
  if (INTERVAL <= 0) {
    console.log("[cleanup] disabled (CLEANUP_INTERVAL_MS<=0)");
    return;
  }
  const timer = setInterval(sweep, INTERVAL);
  timer.unref(); // don't keep process alive
  console.log(`[cleanup] started (every ${INTERVAL / 60000} min, grace ${graceMs() / 1000}s)`);
}

function isRecent(item) {
  if (!item?.last_modified) return false;
  const t = new Date(item.last_modified).getTime();
  return Number.isFinite(t) && (Date.now() - t) < graceMs();
}

async function sweep() {
  try {
    // 1. S3/FS objects with no matching DB row (orphans)
    const assets = db.prepare("SELECT project_id, virtual_path FROM assets").all();
    const known = new Set(assets.map((a) => `${a.project_id}:${a.virtual_path}`));

    if (driver() === "s3") {
      const projects = db.prepare("SELECT id FROM projects").all();
      for (const { id } of projects) {
        let marker = "";
        do {
          const page = await listFiles(id, { limit: 1000, marker });
          for (const item of page.items) {
            if (known.has(`${id}:${item.virtual_path}`)) continue;
            if (isRecent(item)) { console.log(`[cleanup] skip recent orphan: ${id}/${item.virtual_path}`); continue; }
            console.log(`[cleanup] orphan: ${id}/${item.virtual_path}`);
            await deleteFile(id, item.virtual_path).catch(() => {});
            inc("cleanup_orphans_total");
          }
          marker = page.next;
        } while (marker);
      }
    } else {
      let dirs = [];
      try { dirs = await fs.readdir(root(), { withFileTypes: true }); } catch { dirs = []; }
      for (const d of dirs) {
        if (!d.isDirectory() || !d.name.startsWith("project-")) continue;
        const pid = Number(d.name.replace("project-", ""));
        if (!Number.isInteger(pid)) continue;
        const page = await listFiles(pid, { limit: 100000 });
        for (const item of page.items) {
          if (known.has(`${pid}:${item.virtual_path}`)) continue;
          if (isRecent(item)) { console.log(`[cleanup] skip recent orphan: ${pid}/${item.virtual_path}`); continue; }
          console.log(`[cleanup] orphan: ${pid}/${item.virtual_path}`);
          await deleteFile(pid, item.virtual_path).catch(() => {});
          inc("cleanup_orphans_total");
        }
      }
    }

    // 2. DB rows whose files are gone (stale) — existence check only, never delete live files
    const rows = db.prepare("SELECT id, project_id, virtual_path FROM assets").all();
    for (const row of rows) {
      let present = true;
      try {
        present = await exists(row.project_id, row.virtual_path);
      } catch (e) {
        // transient storage error: assume exists to avoid data loss
        console.error("[cleanup] exists check failed, skipping", row.id, e?.message || e);
        continue;
      }
      if (!present) {
        console.log(`[cleanup] stale row: ${row.id} (${row.virtual_path})`);
        db.prepare("DELETE FROM assets WHERE id = ?").run(row.id);
      }
    }

    console.log("[cleanup] sweep complete");
  } catch (e) {
    console.error("[cleanup] error:", e);
  }
}
