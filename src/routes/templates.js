import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { listTemplates, getTemplate } from "../controllers/templateController.js";

const r = Router();
r.get("/templates", requireAuth, listTemplates);
r.get("/templates/:name", requireAuth, getTemplate);
export default r;
