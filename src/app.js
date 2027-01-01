import express from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { logger } from "./middleware/logger.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { requestId } from "./middleware/requestId.js";
import { metricsMiddleware } from "./metrics.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import templateRoutes from "./routes/templates.js";
import projectRoutes from "./routes/projects.js";
import assetRoutes from "./routes/assets.js";
import healthRoutes from "./routes/health.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(requestId);
app.use(metricsMiddleware);
app.use(helmet());
app.use((req, res, next) => {
  const origin = process.env.CORS_ORIGIN || "http://localhost:3000";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Request-Id");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});
app.use(express.json({ limit: "1mb" }));
app.use(logger);
app.use("/api", apiLimiter);

app.use("/api", healthRoutes);
app.use("/api", authRoutes);
app.use("/api", userRoutes);
app.use("/api", templateRoutes);
app.use("/api", projectRoutes);
app.use("/api", assetRoutes);

app.use((req, res) => {
  res.status(404).json({ code: "NOT_FOUND", message: "Route not found", requestId: req.id });
});

app.use((err, req, res, _next) => {
  const status = err.status || 500;
  const code = err.code || "INTERNAL_ERROR";
  const message = status >= 500 ? (err.message || "Internal error") : (err.message || "Error");
  req.log?.error({ err, requestId: req.id }, "unhandled error");
  if (!res.headersSent) {
    res.status(status).json({ code, message, requestId: req.id, ...(err.details ? { details: err.details } : {}) });
  }
});

export default app;
