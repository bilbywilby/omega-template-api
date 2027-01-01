import bcrypt from "bcryptjs";
import db from "../db.js";
import { signToken } from "../middleware/auth.js";

export async function register(req, res) {
  const { email, password } = req.body;
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return res.status(409).json({ code: "CONFLICT", message: "Email already registered" });
  const password_hash = await bcrypt.hash(password, 10);
  const r = db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(email, password_hash);
  const user = { id: r.lastInsertRowid, email };
  const token = signToken(user);
  res.status(201).json({ token, user: { id: user.id, email: user.email } });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user) return res.status(401).json({ code: "UNAUTHORIZED", message: "Invalid credentials" });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ code: "UNAUTHORIZED", message: "Invalid credentials" });
  const token = signToken(user);
  res.json({ token, user: { id: user.id, email: user.email } });
}
