import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

function driver() { return process.env.STORAGE_DRIVER || "fs"; }
function root() { return path.resolve(process.env.STORAGE_ROOT || "./storage"); }

export function safePath(projectId, virtualPath) {
  const pid = Number(projectId);
  if (!Number.isInteger(pid) || pid < 1) throw Object.assign(new Error("Invalid project id"), { status: 400, code: "INVALID_PATH" });
  const normalized = path.posix.normalize(String(virtualPath)).replace(/^\/+/, "");
  if (!normalized || normalized === "." || normalized.split("/").includes("..") || normalized.includes("\0")) {
    throw Object.assign(new Error("Invalid virtual path"), { status: 400, code: "INVALID_PATH" });
  }
  const base = projectDir(pid);
  const resolved = path.resolve(base, normalized);
  if (!resolved.startsWith(base + path.sep) && resolved !== base) {
    throw Object.assign(new Error("Invalid virtual path"), { status: 400, code: "INVALID_PATH" });
  }
  return { pid, normalized, resolved, base };
}

export function projectDir(projectId) {
  return path.join(root(), `project-${Number(projectId)}`);
}

async function ensureDir(filePath) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
}

// --- FS implementation ---
async function fsWrite(projectId, virtualPath, data) {
  const { resolved, base } = safePath(projectId, virtualPath);
  await fsp.mkdir(base, { recursive: true });
  await ensureDir(resolved);
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  await fsp.writeFile(resolved, buf);
}

function fsReadStream(projectId, virtualPath) {
  const { resolved } = safePath(projectId, virtualPath);
  if (!fs.existsSync(resolved)) {
    const err = new Error("File not found");
    err.status = 404;
    err.code = "NOT_FOUND";
    throw err;
  }
  return fs.createReadStream(resolved);
}

async function fsDelete(projectId, virtualPath) {
  const { resolved } = safePath(projectId, virtualPath);
  try {
    await fsp.unlink(resolved);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
}

async function fsRename(projectId, oldVp, newVp) {
  const src = safePath(projectId, oldVp);
  const dst = safePath(projectId, newVp);
  await fsp.mkdir(dst.base, { recursive: true });
  await ensureDir(dst.resolved);
  await fsp.rename(src.resolved, dst.resolved);
}

async function fsExists(projectId, virtualPath) {
  const { resolved } = safePath(projectId, virtualPath);
  return fs.existsSync(resolved);
}

async function fsList(projectId, { prefix = "", marker = "", limit = 100 } = {}) {
  const base = projectDir(projectId);
  const files = await walk(base);
  const all = files.map((f) => {
    const rel = path.relative(base, f).split(path.sep).join("/");
    const st = fs.statSync(f);
    return { virtual_path: rel, size_bytes: st.size, last_modified: st.mtime.toISOString() };
  }).filter((x) => !prefix || x.virtual_path.startsWith(prefix))
    .sort((a, b) => a.virtual_path.localeCompare(b.virtual_path));
  const start = marker ? Math.max(0, all.findIndex((x) => x.virtual_path > marker)) : 0;
  const page = all.slice(start, start + limit);
  const next = start + limit < all.length ? page[page.length - 1]?.virtual_path ?? null : null;
  return { items: page, next };
}

async function walk(dir) {
  const out = [];
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out;
}

// --- S3 implementation (lazy import) ---
async function s3() {
  return await import("./storage-s3.js");
}

function s3ReadStream(projectId, virtualPath) {
  const out = new Readable({ read() {} });
  (async () => {
    try {
      const mod = await s3();
      const body = await mod.get(projectId, virtualPath);
      if (body && typeof body.pipe === "function") {
        body.pipe(out);
      } else if (body && Symbol.asyncIterator in body) {
        for await (const chunk of body) out.push(Buffer.from(chunk));
        out.push(null);
      } else {
        const buf = Buffer.from(await new Response(body).arrayBuffer());
        out.push(buf);
        out.push(null);
      }
    } catch (e) {
      out.destroy(e);
    }
  })();
  return out;
}

async function s3Write(projectId, virtualPath, data) {
  const mod = await s3();
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data);
  await mod.put(projectId, virtualPath, body);
}

async function s3Delete(projectId, virtualPath) {
  const mod = await s3();
  await mod.remove(projectId, virtualPath);
}

async function s3Rename(projectId, oldVp, newVp) {
  const mod = await s3();
  await mod.copyAndDelete(projectId, oldVp, newVp);
}

async function s3Exists(projectId, virtualPath) {
  try {
    const mod = await s3();
    const body = await mod.get(projectId, virtualPath);
    if (body && typeof body.destroy === "function") body.destroy();
    else if (body && Symbol.asyncIterator in body) {
      for await (const _ of body) { break; }
    }
    return true;
  } catch (e) {
    if (e?.code === "S3_NOT_FOUND" || e?.status === 404) return false;
    throw e;
  }
}

async function s3List(projectId, opts) {
  const mod = await s3();
  return mod.list(projectId, opts);
}

// --- Public API ---
export function readFileStream(projectId, virtualPath) {
  if (driver() === "s3") return s3ReadStream(projectId, virtualPath);
  return fsReadStream(projectId, virtualPath);
}

export async function writeFile(projectId, virtualPath, data) {
  if (driver() === "s3") return s3Write(projectId, virtualPath, data);
  return fsWrite(projectId, virtualPath, data);
}

export async function deleteFile(projectId, virtualPath) {
  if (driver() === "s3") return s3Delete(projectId, virtualPath);
  return fsDelete(projectId, virtualPath);
}

export async function renameFile(projectId, oldVp, newVp) {
  if (driver() === "s3") return s3Rename(projectId, oldVp, newVp);
  return fsRename(projectId, oldVp, newVp);
}

export async function exists(projectId, virtualPath) {
  if (driver() === "s3") return s3Exists(projectId, virtualPath);
  return fsExists(projectId, virtualPath);
}

export async function listFiles(projectId, opts) {
  if (driver() === "s3") return s3List(projectId, opts);
  return fsList(projectId, opts);
}
