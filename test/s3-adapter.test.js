import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import http from "node:http";
import { S3Client, CreateBucketCommand, PutBucketCommand, DeleteObjectCommand,
  ListObjectsV2Command } from "@aws-sdk/client-s3";

let s3rver;
let s3;
let s3mod;
const BUCKET = "omega-projects";

beforeAll(async () => {
  // dynamic import to avoid CJS/ESM surprises at module load
  const mod = await import("s3rver");
  const S3rver = mod.default || mod;
  s3rver = new S3rver({
    configureBuckets: [{ name: BUCKET }],
    silent: true,
    address: "127.0.0.1",
  });
  const address = await s3rver.run();
  const endpoint = `http://127.0.0.1:${address.port}`;

  // set env BEFORE importing the adapter (it reads env at module scope)
  process.env.S3_ENDPOINT = endpoint;
  process.env.S3_FORCE_PATH_STYLE = "true";
  process.env.S3_BUCKET = BUCKET;
  process.env.AWS_ACCESS_KEY_ID = "S3RVER";
  process.env.AWS_SECRET_ACCESS_KEY = "S3RVER";
  process.env.AWS_REGION = "us-east-1";

  s3 = new S3Client({
    region: "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: "S3RVER", secretAccessKey: "S3RVER" },
  });

  // ensure bucket exists (s3rver may already have created it)
  try {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
  } catch {
    // already exists
  }

  s3mod = await import("../src/storage-s3.js");
});

afterAll(async () => {
  if (s3rver) await s3rver.close();
});

beforeEach(async () => {
  const r = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: "projects/" }));
  for (const o of r.Contents || [])
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: o.Key }));
});

describe("s3 adapter", () => {
  it("put + get round-trip", async () => {
    await s3mod.put(1, "hello.txt", Buffer.from("world"));
    const stream = await s3mod.get(1, "hello.txt");
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).toString()).toBe("world");
  });

  it("get missing key throws S3NotFoundError", async () => {
    await expect(s3mod.get(1, "nope.txt")).rejects.toMatchObject({
      code: "S3_NOT_FOUND", status: 404,
    });
  });

  it("remove is idempotent", async () => {
    await s3mod.put(1, "tmp.txt", Buffer.from("x"));
    await s3mod.remove(1, "tmp.txt");
    await expect(s3mod.remove(1, "tmp.txt")).resolves.toBeUndefined();
  });

  it("list preserves trailing-slash prefix", async () => {
    await s3mod.put(1, "docs/spec.md", Buffer.from("a"));
    await s3mod.put(1, "docs-archive/old.md", Buffer.from("b"));
    const r = await s3mod.list(1, { prefix: "docs/" });
    expect(r.items).toHaveLength(1);
    expect(r.items[0].virtual_path).toBe("docs/spec.md");
  });

  it("list rejects .. in prefix", async () => {
    await expect(s3mod.list(1, { prefix: "a/../../etc" }))
      .rejects.toMatchObject({ code: "S3_ERROR" });
  });

  it("rejects invalid pid", async () => {
    await expect(s3mod.put("../2", "x.txt", Buffer.from("x")))
      .rejects.toMatchObject({ code: "S3_ERROR" });
  });
});
