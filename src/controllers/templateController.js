import fs from "node:fs";
import path from "node:path";

const TEMPLATES_DIR = path.resolve("templates/projects");

export function listTemplates(req, res) {
  let entries = [];
  try { entries = fs.readdirSync(TEMPLATES_DIR, { withFileTypes: true }); } catch { entries = []; }
  const items = entries.filter((e) => e.isDirectory()).map((e, i) => ({ id: i + 1, name: e.name }));
  res.json(items);
}

export function getTemplate(req, res) {
  const name = req.params.name;
  const dir = path.join(TEMPLATES_DIR, name);
  if (!fs.existsSync(dir)) return res.status(404).json({ code: "NOT_FOUND", message: "Template not found" });
  res.json({ name });
}
