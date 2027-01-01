# Operations

## WebSocket Protocol

```
Client → Server:
  { type: "subscribe", projectId: 123 }
  { type: "reauth", token: "jwt", requestId: "uuid" }

Server → Client:
  { type: "reauth_required", requestId: "uuid" }
  { type: "reauth_ok", requestId: "uuid" }
  { type: "reauth_rejected", requestId: "uuid" }
  { event: "asset.updated", data: {...}, ts: 1700000000 }
```

| Close Code | Meaning |
|-----------|---------|
| 4000 | Missing token/project |
| 4001 | Invalid JWT |
| 4002 | Reauth failure / policy close |
| 1001 | Server shutting down |

Ping every 30 s. No pong → `terminate()`.
`bufferedAmount > 1 MiB` → skip send (backpressure).

## S3 Adapter Flow

```
writeFile(pid, vp, data)
  → key(pid, vp)          # assertPid + normalize
  → Upload (8 MiB parts)
  → on error: classify(e)

readFileStream(pid, vp)
  → GetObjectCommand
  → returns Readable stream
  → controller: stream.pipe(res)
```

`forcePathStyle` auto-on when `S3_ENDPOINT` is set (s3rver, MinIO, Ceph).

## Error Classification

| SDK Error | Class | HTTP |
|-----------|-------|------|
| `NoSuchKey` | S3NotFoundError | 404 |
| `Throttling` | S3TransientError | 503/502 |
| `InternalError` | S3TransientError | 503/502 |
| anything else | S3Error | 502 |

`retryable = true` on transient → client can retry.

## Compensation Pattern

```
upload:
  writeFile → INSERT
  INSERT fails → deleteFile (compensate)

patch:
  renameFile → UPDATE
  UPDATE fails → renameFile back

putText/putRaw:
  writeFile → UPDATE size_bytes
  UPDATE fails → write empty buffer (compensate)
```

No transactions across S3 + SQLite — compensating actions keep them in sync.

## Shutdown Sequence

```
SIGTERM/SIGINT
  → closeWs()           # 5s timeout, close clients (1001)
  → server.close()      # drain HTTP
  → db.close()          # SQLite
  → process.exit(0)

uncaughtException
  → log + shutdown("uncaughtException")
```

## Orphan Cleanup (hourly)

1. List S3/FS objects per project.
2. Compare against `assets` table.
3. Delete orphans (no DB row) **only if older than grace period** (`CLEANUP_GRACE_MS`, default 5 min) to avoid upload/insert races.
4. Delete stale DB rows (no file) using an existence check only (never delete-probe live files).
5. On transient existence-check errors, skip the row (assume exists).

`timer.unref()` — doesn't block shutdown.

## Fly.io Volume Facts

| Fact | Impact |
|------|--------|
| Host-pinned | No migration |
| 1 vol / machine | No scale-out |
| Daily snapshots | 24 h RPO |
| Auto-extend | Safety net only |

Mitigation: `snapshot_retention = 14`, manual snapshot before migrations.

## Rollout Gate

| Step | Pass Criteria |
|------|--------------|
| vitest | 0 failures |
| loadtest | < 1% errors |
| health | all checks true |
| WS connect | socket open |
| 50 MB upload | < 10 s |

All 5 must pass before `fly deploy`.

## Security Audit Checklist

| # | Check | Status |
|---|-------|--------|
| 1 | Path traversal | blocked (`safePath`/`key` normalize + `..` reject) |
| 2 | Symlink escape | fs lexical + resolved path guard (strengthen with realpath on write) |
| 3 | IDOR (assets) | ownership-scoped queries (404) |
| 4 | SSRF (webhooks) | TBD (webhook routes not fully implemented) |
| 5 | Rate limit | in-memory by default; Redis-backed limiter available via deps (wire-up TBD) |
| 6 | Brute force | auth limiter (30 / 15 min) |
| 7 | JWT expiry | TTL + issuer/audience verify; WS reauth supported |
| 8 | Security headers | helmet + CORS |
| 9 | Quota | `MAX_PROJECT_BYTES` (default 50 MB / project) |
| 10 | Text cap | 5 MiB (`getText`) |

## v2 Migration Path

| Step | From | To |
|------|------|-----|
| 1 | SQLite | Postgres |
| 2 | FS/S3 | S3 only (optional) |
| 3 | Single node | LiteFS / multi-node |
| 4 | WS in-memory rooms | Redis pub/sub / CRDT |
| 5 | Raw files | CDN |

Each is a 1–2 day task. Postgres is the highest-leverage move (unlocks row-level locking on quota, `LISTEN/NOTIFY` as WS fallback, and scheduled cleanup).
