import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const orig = {
  STORAGE_DRIVER: process.env.STORAGE_DRIVER,
  STORAGE_ROOT: process.env.STORAGE_ROOT,
  DB_PATH: process.env.DB_PATH,
  JWT_SECRET: process.env.JWT_SECRET,
};

let app;
let token;
let projectId;

beforeAll(async () => {
  process.env.STORAGE_DRIVER = "fs";
  process.env.STORAGE_ROOT = path.join(os.tmpdir(), `omega-test-fs-${process.pid}`);
  process.env.DB_PATH = path.join(os.tmpdir(), `omega-test-fs-${process.pid}.db`);
  process.env.JWT_SECRET = "test-secret";
  fs.mkdirSync(process.env.STORAGE_ROOT, { recursive: true });

  const mod = await import("../src/app.js");
  app = mod.default;
});

afterAll(() => {
  for (const [k, v] of Object.entries(orig)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("health", () => {
  it("GET /api/health returns ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

describe("auth + projects", () => {
  it("registers a user", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "test@example.com", password: "password123" });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    token = res.body.token;
  });

  it("creates a project", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "My Project", template_id: 1 });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe("My Project");
    projectId = res.body.id;
  });

  it("lists projects", async () => {
    const res = await request(app)
      .get("/api/projects")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.some((p) => p.id === projectId)).toBe(true);
  });

  it("gets a project", async () => {
    const res = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(projectId);
  });
});
