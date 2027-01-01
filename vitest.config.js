import { defineConfig } from "vitest/config";
import path from "node:path";
import os from "node:os";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: "./test/setup.js",
    fileParallelism: false,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    env: {
      STORAGE_ROOT: path.join(os.tmpdir(), `omega-test-${process.pid}`),
      REDIS_URL: "redis://localhost:0",
      STORAGE_DRIVER: "s3",
      S3_FORCE_PATH_STYLE: "true",
      S3_BUCKET: "omega-projects",
      AWS_ACCESS_KEY_ID: "test",
      AWS_SECRET_ACCESS_KEY: "test",
      AWS_REGION: "us-east-1",
    },
  },
});
