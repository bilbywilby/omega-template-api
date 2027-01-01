import db from "../db.js";
import { readFileStream, writeFile, deleteFile, renameFile, safePath } from "../storage.js";
import { broadcast } from "../ws.js";
import { toErrorBody } from "../errors.js";
import { inc, observeUploadLatency } from "../metrics.js";

const MAX_BYTES = Number(process.env.MAX_PROJECT_BYTES) || 50 * 1024 * 1024;
const MAX_TEXT_BYTES = 5 * 1024 * 1024; // 5 MiB cap for /text endpoint

class QuotaError extends Error {
  constructor(msg) { super(msg); this.status = 413; this.code = "QUOTA_EXCEEDED"; }
}

function checkQuota(projectId, incoming, existing = 0) {
  const row = db
    .prepare("SELECT COALESCE(SUM(size_bytes),0) AS total FROM assets WHERE project_id = ?")
    .get(projectId);
  if (row.total - existing + incoming > MAX_BYTES) {
    inc("quota_rejections_total");
    throw new QuotaError(`Quota exceeded (${MAX_BYTES / 1024 / 1024} MB)`);
  }
}

function handleError(res, e) {
  const status = e.status || 400;
  res.status(status).json(toErrorBody(e));
}

export async function list(req, res) {
  const rows = db
    .prepare("SELECT * FROM assets WHERE project_id = ? AND user_id = ?")
    .all(req.params.id, req.user.sub);
  res.json(rows);
}

export async function upload(req, res) {
  const { virtual_path, asset_type } = req.body;
  if (!virtual_path)
    return res.status(422).json({ code: "VALIDATION", message: "virtual_path required" });
  try {
    safePath(req.params.id, virtual_path);
    const buf = req.file?.buffer || Buffer.alloc(0);
    checkQuota(req.params.id, buf.length);
    const t0 = Date.now();
    await writeFile(req.params.id, virtual_path, buf);
    observeUploadLatency(Date.now() - t0);
    try {
      const r = db
        .prepare("INSERT INTO assets (project_id,user_id,virtual_path,asset_type,size_bytes) VALUES (?,?,?,?,?)")
        .run(req.params.id, req.user.sub, virtual_path, asset_type || "file", buf.length);
      inc("assets_created_total");
      broadcast(req.params.id, "asset.created", { id: r.lastInsertRowid, virtual_path });
      res.status(201).json({ id: r.lastInsertRowid, virtual_path, asset_type });
    } catch (dbErr) {
      // compensate: remove orphan S3/FS object
      await deleteFile(req.params.id, virtual_path).catch(() => {});
      throw dbErr;
    }
  } catch (e) { handleError(res, e); }
}

export function get(req, res) {
  const a = db
    .prepare("SELECT * FROM assets WHERE id=? AND project_id=? AND user_id=?")
    .get(req.params.assetId, req.params.id, req.user.sub);
  if (!a) return res.status(404).json({ code: "NOT_FOUND", message: "Asset not found" });
  try {
    const stream = readFileStream(a.project_id, a.virtual_path);
    res.set("Content-Type", "application/octet-stream");
    stream.pipe(res);
    stream.on("error", (e) => {
      stream.destroy();
      if (!res.headersSent) {
        const status = e.status || (e.message.includes("not found") ? 404 : 502);
        res.status(status).json(toErrorBody(e));
      } else { res.destroy(); }
    });
  } catch (e) { handleError(res, e); }
}

export async function patch(req, res) {
  const { virtualPath, assetType } = req.body;
  const a = db
    .prepare("SELECT * FROM assets WHERE id=? AND project_id=? AND user_id=?")
    .get(req.params.assetId, req.params.id, req.user.sub);
  if (!a) return res.status(404).json({ code: "NOT_FOUND", message: "Asset not found" });
  const newVp = virtualPath || a.virtual_path;
  try {
    if (newVp !== a.virtual_path) {
      await renameFile(a.project_id, a.virtual_path, newVp);
      try {
        db.prepare("UPDATE assets SET virtual_path=?, asset_type=? WHERE id=?")
          .run(newVp, assetType || a.asset_type, a.id);
      } catch (dbErr) {
        // compensate: rename back
        await renameFile(a.project_id, newVp, a.virtual_path).catch(() => {});
        throw dbErr;
      }
    } else {
      db.prepare("UPDATE assets SET asset_type=? WHERE id=?")
        .run(assetType || a.asset_type, a.id);
    }
    broadcast(a.project_id, "asset.updated", { id: a.id, virtual_path: newVp });
    res.json({ ...a, virtual_path: newVp, asset_type: assetType || a.asset_type });
  } catch (e) { handleError(res, e); }
}

export async function remove(req, res) {
  const a = db
    .prepare("SELECT * FROM assets WHERE id=? AND project_id=? AND user_id=?")
    .get(req.params.assetId, req.params.id, req.user.sub);
  if (!a) return res.status(404).json({ code: "NOT_FOUND", message: "Asset not found" });
  try {
    await deleteFile(a.project_id, a.virtual_path);
  } catch (e) {
    console.error("[remove:deleteFile]", e);
  }
  db.prepare("DELETE FROM assets WHERE id=?").run(a.id);
  inc("assets_deleted_total");
  broadcast(a.project_id, "asset.deleted", { id: a.id, virtual_path: a.virtual_path });
  res.status(204).end();
}

export function getText(req, res) {
  const a = db
    .prepare("SELECT * FROM assets WHERE id=? AND project_id=? AND user_id=?")
    .get(req.params.assetId, req.params.id, req.user.sub);
  if (!a) return res.status(404).json({ code: "NOT_FOUND", message: "Asset not found" });
  try {
    const stream = readFileStream(a.project_id, a.virtual_path);
    let chunks = [];
    let total = 0;
    let settled = false;
    stream.on("data", (c) => {
      total += c.length;
      if (total > MAX_TEXT_BYTES) {
        stream.destroy();
        if (settled) return;
        settled = true;
        res.status(413).json({
          code: "TEXT_TOO_LARGE",
          message: `Text exceeds ${MAX_TEXT_BYTES / 1024 / 1024} MiB limit`,
        });
        return;
      }
      chunks.push(c);
    });
    stream.on("end", () => {
      if (settled) return;
      settled = true;
      res.json({ text: Buffer.concat(chunks).toString("utf8") });
    });
    stream.on("error", (e) => {
      stream.destroy();
      if (settled) return;
      settled = true;
      if (!res.headersSent) handleError(res, e);
      else res.destroy();
    });
  } catch (e) { handleError(res, e); }
}

export async function putText(req, res) {
  const { text } = req.body;
  if (text === undefined)
    return res.status(422).json({ code: "VALIDATION", message: "text required" });
  const a = db
    .prepare("SELECT * FROM assets WHERE id=? AND project_id=? AND user_id=?")
    .get(req.params.assetId, req.params.id, req.user.sub);
  if (!a) return res.status(404).json({ code: "NOT_FOUND", message: "Asset not found" });
  try {
    const incoming = Buffer.byteLength(text);
    checkQuota(a.project_id, incoming, a.size_bytes);
    const t0 = Date.now();
    await writeFile(a.project_id, a.virtual_path, text);
    observeUploadLatency(Date.now() - t0);
    try {
      db.prepare("UPDATE assets SET size_bytes=? WHERE id=?").run(incoming, a.id);
    } catch (dbErr) {
      // compensate: revert to empty (or original if you cached it)
      await writeFile(a.project_id, a.virtual_path, Buffer.alloc(0)).catch(() => {});
      throw dbErr;
    }
    broadcast(a.project_id, "asset.updated", { id: a.id, virtual_path: a.virtual_path });
    res.json({ detail: "saved" });
  } catch (e) { handleError(res, e); }
}

export async function putRaw(req, res) {
  const a = db
    .prepare("SELECT * FROM assets WHERE id=? AND project_id=? AND user_id=?")
    .get(req.params.assetId, req.params.id, req.user.sub);
  if (!a) return res.status(404).json({ code: "NOT_FOUND", message: "Asset not found" });
  try {
    const buf = req.file?.buffer || Buffer.alloc(0);
    checkQuota(a.project_id, buf.length, a.size_bytes);
    const t0 = Date.now();
    await writeFile(a.project_id, a.virtual_path, buf);
    observeUploadLatency(Date.now() - t0);
    try {
      db.prepare("UPDATE assets SET size_bytes=? WHERE id=?").run(buf.length, a.id);
    } catch (dbErr) {
      await writeFile(a.project_id, a.virtual_path, Buffer.alloc(0)).catch(() => {});
      throw dbErr;
    }
    broadcast(a.project_id, "asset.updated", { id: a.id, virtual_path: a.virtual_path });
    res.json({ detail: "replaced" });
  } catch (e) { handleError(res, e); }
}
