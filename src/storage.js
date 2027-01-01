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

// --- S3 implementation (lazy import) ---
async function s3() {
  return await import("./storage-s3.js");
}

function s3ReadStream(projectId, virtualPath) {
  // Return a PassThrough-like wrapper: we need to return a stream synchronously-ish.
  // But s3.get is async. assetController expects a stream with .pipe() and .on().
  // We'll return a Readable that defers.
  const out = new Readable({ read() {} });
  (async () => {
    try {
      const mod = await s3();
      const body = await mod.get(projectId, virtualPath);
      // body is a web stream / readable in Node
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
