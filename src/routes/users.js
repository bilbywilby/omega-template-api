import { Router } from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { me } from "../controllers/userController.js";

const r = Router();
r.get("/me", requireAuth, me);
r.get("/me/audit", requireAuth, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM audit WHERE user_id = ? ORDER BY id DESC LIMIT 50")
    .all(req.user.sub);
  res.json(rows);
});
export default r;
