import express from "express";
import helmet from "helmet";
import { logger } from "./middleware/logger.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import templateRoutes from "./routes/templates.js";
import projectRoutes from "./routes/projects.js";
import assetRoutes from "./routes/assets.js";
import healthRoutes from "./routes/health.js";

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(logger);
app.use("/api", apiLimiter);

app.use("/api", healthRoutes);
app.use("/api", authRoutes);
app.use("/api", userRoutes);
app.use("/api", templateRoutes);
app.use("/api", projectRoutes);
app.use("/api", assetRoutes);

app.use((err, req, res, _next) => {
  const status = err.status || 500;
  const code = err.code || "INTERNAL_ERROR";
  req.log?.error({ err }, "unhandled error");
  if (!res.headersSent) res.status(status).json({ code, message: err.message || "Internal error" });
});

export default app;
