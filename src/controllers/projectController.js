import db from "../db.js";
import { deleteFile } from "../storage.js";

export function create(req, res) {
  const { name, template_id } = req.body;
  const r = db.prepare("INSERT INTO projects (user_id, name, template_id) VALUES (?,?,?)")
    .run(req.user.sub, name, template_id || null);
  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(r.lastInsertRowid);
  res.status(201).json(project);
}

export function list(req, res) {
  const rows = db.prepare("SELECT * FROM projects WHERE user_id = ? ORDER BY id DESC").all(req.user.sub);
  res.json(rows);
}

export function getOne(req, res) {
  const row = db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(req.params.id, req.user.sub);
  if (!row) return res.status(404).json({ code: "NOT_FOUND", message: "Project not found" });
  res.json(row);
}

export async function remove(req, res) {
  const row = db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(req.params.id, req.user.sub);
  if (!row) return res.status(404).json({ code: "NOT_FOUND", message: "Project not found" });
  const assets = db.prepare("SELECT virtual_path FROM assets WHERE project_id = ?").all(row.id);
  for (const a of assets) {
    await deleteFile(row.id, a.virtual_path).catch(() => {});
  }
  db.prepare("DELETE FROM assets WHERE project_id = ?").run(row.id);
  db.prepare("DELETE FROM projects WHERE id = ?").run(row.id);
  res.status(204).end();
}
