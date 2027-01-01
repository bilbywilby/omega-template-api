import db from "../db.js";

export function me(req, res) {
  const user = db.prepare("SELECT id, email, created_at FROM users WHERE id = ?").get(req.user.sub);
  if (!user) return res.status(404).json({ code: "NOT_FOUND", message: "User not found" });
  res.json(user);
}
