import fs from "node:fs";
import path from "node:path";

const root = process.env.STORAGE_ROOT;
if (root) {
  fs.mkdirSync(root, { recursive: true });
}

// Ensure a clean DB per test process by using a temp DB path.
// The db module reads DB_PATH; default to a temp file.
if (!process.env.DB_PATH) {
  process.env.DB_PATH = path.join(root || "/tmp", `omega-test-${process.pid}.db`);
}
