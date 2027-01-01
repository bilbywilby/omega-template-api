import { z } from "zod";

const bool = (v, d = false) => {
  if (v === undefined || v === "") return d;
  return ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
};

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().positive().default(8080),
  JWT_SECRET: z.string().min(1).default("dev-secret-change-me"),
  JWT_ISSUER: z.string().default("OmegaApi"),
  JWT_AUDIENCE: z.string().default("OmegaClient"),
  JWT_TTL: z.coerce.number().int().positive().default(604800),
  STORAGE_DRIVER: z.enum(["fs", "s3"]).default("fs"),
  STORAGE_ROOT: z.string().default("./storage"),
  TEMPLATES_ROOT: z.string().default("./templates/projects"),
  DB_PATH: z.string().optional(),
  MAX_PROJECT_BYTES: z.coerce.number().int().positive().default(50 * 1024 * 1024),
  S3_BUCKET: z.string().default("omega-projects"),
  S3_ENDPOINT: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.string().optional(),
  AWS_REGION: z.string().default("us-east-1"),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  REDIS_URL: z.string().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  CLEANUP_INTERVAL_MS: z.coerce.number().int().nonnegative().default(3600000),
  LOG_LEVEL: z.string().default("info"),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
});

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid config: ${issues}`);
  }
  const c = parsed.data;
  return {
    ...c,
    isProd: c.NODE_ENV === "production",
    s3ForcePathStyle: bool(c.S3_FORCE_PATH_STYLE, Boolean(c.S3_ENDPOINT)),
  };
}

let _config;
export function config() {
  if (!_config) _config = loadConfig(process.env);
  return _config;
}

export function resetConfig() { _config = undefined; }
