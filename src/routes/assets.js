import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../middleware/auth.js";
import { audit } from "../middleware/audit.js";
import { list, upload, get, patch, remove, getText, putText, putRaw } from "../controllers/assetController.js";

const uploadMw = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const r = Router();

r.use("/projects/:id/assets", requireAuth);
r.get("/projects/:id/assets", list);
r.post("/projects/:id/assets", uploadMw.single("file"), upload);
r.get("/projects/:id/assets/:assetId", get);
r.patch("/projects/:id/assets/:assetId", patch);
r.delete("/projects/:id/assets/:assetId", audit("delete", "asset"), remove);
r.get("/projects/:id/assets/:assetId/text", getText);
r.put("/projects/:id/assets/:assetId/text", audit("write", "asset"), putText);
r.put("/projects/:id/assets/:assetId/raw", uploadMw.single("file"), putRaw);

export default r;
