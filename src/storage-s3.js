import { S3Client, GetObjectCommand, DeleteObjectCommand,
  ListObjectsV2Command, CopyObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import path from "node:path";
import { S3NotFoundError, S3TransientError, S3Error } from "./errors.js";
import { inc } from "./metrics.js";

const s3 = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  endpoint: process.env.S3_ENDPOINT || undefined,
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true"
    || Boolean(process.env.S3_ENDPOINT),
  credentials: (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY)
    ? {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      }
    : undefined,
});
const BUCKET = process.env.S3_BUCKET || "omega-projects";
const TRANSIENT_CODES = new Set([
  "InternalError", "Throttling", "SlowDown", "RequestTimeout",
]);

function classify(e) {
  const name = e?.name ?? "Error";
  const status = e?.$metadata?.httpStatusCode;
  inc("s3_errors_total");
  if (name === "NoSuchKey") return new S3NotFoundError();
  if (TRANSIENT_CODES.has(name) || status === 503)
    return new S3TransientError(`S3 transient: ${name}`, { code: name });
  return new S3Error(`S3 error: ${e?.message ?? "unknown"}`, { name });
}

function assertPid(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n < 1)
    throw new S3Error("Invalid project id");
  return n;
}

function key(pid, vp) {
  const n = assertPid(pid);
  const normalized = path.posix.normalize(String(vp)).replace(/^\/+/, "");
  if (!normalized || normalized === "." ||
      normalized.split("/").includes("..") || normalized.includes("\0"))
    throw new S3Error("Invalid S3 virtual path");
  return `projects/${n}/${normalized}`;
}

function encodeKey(k) {
  return k.split("/").map(encodeURIComponent).join("/");
}

export async function put(pid, vp, body) {
  try {
    await new Upload({
      client: s3,
      params: { Bucket: BUCKET, Key: key(pid, vp), Body: body },
      partSize: 8 * 1024 * 1024,
      queueSize: 4,
    }).done();
    inc("s3_uploads_total");
  } catch (e) {
    console.error("[s3:put]", e);
    throw classify(e);
  }
}

export async function get(pid, vp) {
  try {
    const r = await s3.send(new GetObjectCommand({
      Bucket: BUCKET, Key: key(pid, vp),
    }));
    inc("s3_downloads_total");
    return r.Body;
  } catch (e) {
    console.error("[s3:get]", e);
    throw classify(e);
  }
}

export async function remove(pid, vp) {
  try {
    await s3.send(new DeleteObjectCommand({
      Bucket: BUCKET, Key: key(pid, vp),
    }));
  } catch (e) {
    if (e?.name === "NoSuchKey") return;
    console.error("[s3:remove]", e);
    throw classify(e);
  }
}

export async function copyAndDelete(pid, oldVp, newVp) {
  try {
    await s3.send(new CopyObjectCommand({
      Bucket: BUCKET,
      CopySource: `${BUCKET}/${encodeKey(key(pid, oldVp))}`,
      Key: key(pid, newVp),
    }));
  } catch (e) {
    console.error("[s3:copyAndDelete]", e);
    throw classify(e);
  }
  await remove(pid, oldVp);
}

const MAX_LIMIT = 1000;

export async function list(pid, { prefix = "", marker = "", limit = 100 } = {}) {
  const n = assertPid(pid);
  const clamped = Math.min(Math.max(Number(limit) || 100, 1), MAX_LIMIT);

  // normalize prefix, preserve trailing slash
  const rawNorm = prefix
    ? path.posix.normalize(String(prefix)).replace(/^\/+/, "")
    : "";
  const segments = rawNorm ? rawNorm.split("/") : [];
  if (segments.includes("..") || (prefix && String(prefix).includes("\0")))
    throw new S3Error("Invalid list prefix");
  const keepTrailing = String(prefix).endsWith("/") && rawNorm && !rawNorm.endsWith("/");
  const safePrefix = rawNorm && rawNorm !== "."
    ? `${rawNorm}${keepTrailing ? "/" : ""}`
    : "";

  try {
    const r = await s3.send(new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: `projects/${n}/${safePrefix}`,
      ContinuationToken: marker || undefined,
      MaxKeys: clamped,
    }));
    return {
      items: (r.Contents || []).map((o) => ({
        virtual_path: o.Key.replace(`projects/${n}/`, ""),
        size_bytes: o.Size,
        last_modified: o.LastModified ? new Date(o.LastModified).toISOString() : null,
      })),
      next: r.IsTruncated ? r.NextContinuationToken : null,
    };
  } catch (e) {
    console.error("[s3:list]", e);
    throw classify(e);
  }
}
