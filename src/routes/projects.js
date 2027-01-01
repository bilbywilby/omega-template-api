import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { validate, projectCreate } from "../middleware/validate.js";
import { audit } from "../middleware/audit.js";
import { create, list, getOne, remove } from "../controllers/projectController.js";

const r = Router();
r.use("/projects", requireAuth);
r.post("/projects", audit("create", "project"), validate(projectCreate), create);
r.get("/projects", list);
r.get("/projects/:id", getOne);
r.delete("/projects/:id", audit("delete", "project"), remove);
export default r;
