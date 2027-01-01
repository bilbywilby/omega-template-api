import db from "./db.js";
import { deleteFile } from "./storage.js";
import fs from "node:fs/promises";
import fssync from "node:fs";
import path from "node:path";

const driver = process.env.STORAGE_DRIVER || "fs";
const INTERVAL = Number(process.env.CLEANUP_INTERVAL_MS) || 3600_000; // 1h
const ROOT = path.resolve(process.env.STORAGE_ROOT || "./storage");

export function startCleanup() {
  const timer = setInterval(sweep, INTERVAL);
  timer.unref(); // don't keep process alive
  console.log(`[cleanup] started (every ${INTERVAL / 60000} min)`);
}

async function sweep() {
  try {
    // 1. S3/FS objects with no matching DB row
    const assets = db.prepare("SELECT project_id, virtual_path FROM assets").all();
    const known = new Set(assets.map((a) => `${a.project_id}:${a.virtual_path}`));

    if (driver === "s3") {
      const { list } = await import("./storage-s3.js");
      const projects = db.prepare("SELECT id FROM projects").all();
      for (const { id } of projects) {
        let marker = "";
        do {
          const page = await list(id, { limit: 1000, marker });
          for (const item of page.items) {
            if (!known.has(`${id}:${item.virtual_path}`)) {
              console.log(`[cleanup] orphan: ${id}/${item.virtual_path}`);
              await deleteFile(id, item.virtual_path).catch(() => {});
            }
          }
          marker = page.next;
        } while (marker);
      }
    } else {
      // fs: walk project dirs
      let dirs = [];
      try { dirs = await fs.readdir(ROOT, { withFileTypes: true }); } catch { dirs = []; }
      for (const d of dirs) {
        if (!d.isDirectory() || !d.name.startsWith("project-")) continue;
        const pid = Number(d.name.replace("project-", ""));
        if (!Number.isInteger(pid)) continue;
        const files = await walk(path.join(ROOT, d.name));
        for (const f of files) {
          const vp = path.relative(path.join(ROOT, d.name), f).split(path.sep).join("/");
          if (!known.has(`${pid}:${vp}`)) {
            console.log(`[cleanup] orphan: ${pid}/${vp}`);
            await fs.unlink(f).catch(() => {});
          }
        }
      }
    }

    // 2. DB rows whose files are gone (stale) — check existence, do NOT delete existing files
    const rows = db.prepare("SELECT id, project_id, virtual_path FROM assets").all();
    for (const row of rows) {
      const exists = await fileExists(row.project_id, row.virtual_path);
      if (!exists) {
        console.log(`[cleanup] stale row: ${row.id} (${row.virtual_path})`);
        db.prepare("DELETE FROM assets WHERE id = ?").run(row.id);
      }
    }

    console.log("[cleanup] sweep complete");
  } catch (e) {
    console.error("[cleanup] error:", e);
  }
}

async function fileExists(projectId, virtualPath) {
  if (driver === "s3") {
    try {
      const { get } = await import("./storage-s3.js");
      const body = await get(projectId, virtualPath);
      // destroy stream if possible to avoid leak
      if (body && typeof body.destroy === "function") body.destroy();
      return true;
    } catch (e) {
      if (e?.code === "S3_NOT_FOUND" || e?.status === 404) return false;
      return true; // on transient errors, assume exists
    }
  } else {
    const file = path.join(ROOT, `project-${Number(projectId)}`, virtualPath);
    return fssync.existsSync(file);
  }
}

async function walk(dir) {
  const out = [];
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out;
}
