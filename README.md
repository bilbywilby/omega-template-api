# omega-template-api

omega-template-api is a Node.js/Express REST API for creating and managing template-based projects, with per-project file storage (local filesystem or S3), real-time WebSocket sync, audit logging, rate limiting, and a background orphan-cleanup job. It is at v1.4 plus the v2 roadmap. Several items below are marked **TBD** because they were not in the code shared so far, and the **Known issues** section lists defects to fix before production use.

---

## Overview

The API manages **projects**, each created from a **template** directory. Each project holds **assets** (virtual paths mapped to stored files). Storage is selected at runtime through an adapter, so the same routes work against the local filesystem (`fs`) or S3 (`s3`). The API is served under the `/api` prefix.

---

## Features

- **JWT authentication** (issuer `OmegaApi`, audience `OmegaClient`) and `requireAuth` middleware
- **Project and asset management** with per-user ownership checks
- **Storage adapter** (`fs` or `s3`) with path-traversal guard (`safePath`) and quota checks (`checkQuota`, replacement-aware)
- **Paginated file listing** for S3 projects
- **Webhooks** with IDOR and SSRF protections
- **WebSocket sync** at `/api/ws` with token-based reauthentication
- **Audit trail** for successful mutations, queryable per user
- **Rate limiting** backed by Redis, with a Redis health gate at startup
- **Orphan cleanup** sweeper (hourly by default)
- **Security headers**, input sanitization, and configurable CORS
- **Graceful shutdown** on `SIGTERM` and `SIGINT`

---

## Architecture

### Layout

```
omega-template-api/
├── src/
│   ├── app.js, index.js, db.js
│   ├── storage.js            # adapter: fs | s3
│   ├── storage-s3.js         # S3 driver (upload, get, remove, copyAndDelete, list)
│   ├── errors.js
│   ├── webhooks.js
│   ├── ws.js                 # WebSocket server, broadcast, reauth
│   ├── cleanup.js            # orphan sweeper
│   ├── routes/               # auth, users, templates, projects, assets, health
│   ├── controllers/          # auth, user, template, project, asset
│   └── middleware/           # auth, rateLimit, validate, logger, audit
├── templates/projects/default/
├── test/                     # setup.js, projects.test.js, s3-adapter.test.js
├── scripts/                  # backup.sh, loadtest.js
├── .github/workflows/ci.yml
├── Dockerfile, docker-compose.yml, fly.toml, nginx.conf
├── openapi.yaml, package.json, vitest.config.js
```

### Request flow

A request passes through logging, security headers, rate limiting, auth, validation, and then the controller. Controllers call the storage adapter for file bytes and SQLite (via `better-sqlite3`) for metadata. Successful mutations are recorded in the audit table and, for asset writes, broadcast over WebSocket.

### Data model

- **projects**: `id`, owner, name, template reference
- **assets**: `id`, `project_id`, `user_id`, `virtual_path`, `asset_type`, `size_bytes`
- **audit**: `user_id`, `action`, `entity_type`, `entity_id`, `meta` (JSON), `ip`, timestamp (**TBD**: confirm column set and timestamp field)

### Storage layout

- **fs**: `${STORAGE_ROOT}/project-{id}/{virtual_path}`
- **s3**: `s3://{S3_BUCKET}/projects/{id}/{virtual_path}`
- **Templates** are always read from `TEMPLATES_ROOT` (default `./templates/projects`) and copied into the project on creation.

---

## Requirements

- Node.js (**TBD**: the manifest does not pin a version; confirm the version used in the Dockerfile and CI)
- Redis (for rate limiting)
- Docker and Docker Compose (optional, for local stack)
- Fly.io CLI (for the documented deployment path)
- AWS credentials or an S3-compatible endpoint, only if `STORAGE_DRIVER=s3`

---

## Getting Started

```bash
npm install
cp .env.example .env        # (TBD: confirm .env.example exists; the repo has a .env)
npx vitest run              # run the test suite
docker compose up -d        # start the local stack
curl -sf http://localhost:8080/api/health
```

Without Docker, start the server with `node src/index.js` after setting the variables in the next section and making sure Redis is reachable.

---

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP listen port |
| `JWT_SECRET` | none | Signing secret for JWTs. Required. |
| `JWT_TTL` | `604800` | Token lifetime in seconds (7 days) |
| `STORAGE_DRIVER` | `fs` | `fs` or `s3` |
| `STORAGE_ROOT` | `./storage` | Root for project files on fs |
| `TEMPLATES_ROOT` | `./templates/projects` | Template source directory |
| `AWS_REGION` | `us-east-1` | S3 region |
| `AWS_ACCESS_KEY_ID` | none | S3 credential |
| `AWS_SECRET_ACCESS_KEY` | none | S3 credential |
| `S3_ENDPOINT` | none | Custom endpoint (MinIO, s3rver, etc.) |
| `S3_BUCKET` | `omega-projects` | Bucket name |
| `CLEANUP_INTERVAL_MS` | `3600000` | Orphan sweep interval |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed frontend origin |
| Redis connection variable | **TBD** | Not shown in the shared code |

Never commit real values for `JWT_SECRET` or AWS keys. Confirm that `.env` is listed in `.gitignore`.

---

## API Reference

All routes are mounted under `/api`. The table covers routes referenced in the shared code. Routes marked **TBD** exist in the manifest but their handlers were not shared.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/health` | No | Liveness and dependency check (**TBD**: confirm what it checks) |
| POST | `/api/auth/register` | No | Returns `token` |
| POST | `/api/projects` | Yes | Body: `name`, `template_id`. Audited as `create project`. |
| DELETE | `/api/projects/:id` | Yes | Audited as `delete project` |
| GET / PUT | `/api/projects/:id/assets/:assetId/text` | Yes | PUT audited as `write asset` |
| DELETE | `/api/projects/:id/assets/:assetId` | Yes | Audited as `delete asset`. Returns 204 or 404. |
| GET | `/api/projects/:id/files` | Yes | Query: `prefix`, `marker`, `limit` (default 100). Returns `{ items, next }`. |
| GET | `/api/me/audit` | Yes | Last 50 audit rows for the caller |
| WS | `/api/ws?token=...&project=...` | Token | Real-time events (see below) |
| POST | asset upload | Yes | **TBD**: route and body shape not shared |
| Template routes | **TBD** | | `listTemplates` exists in storage |
| Webhook routes | **TBD** | | Implemented in `webhooks.js` |

### Error responses

- **400**: generic failure in asset controller
- **404**: asset or file not found
- **422**: missing `virtual_path`
- **429**: rate limit exceeded (**TBD**: confirm)
- **502**: upstream storage failure (S3)
- **5xx**: unhandled errors

The target error shape is `{ code, message, details? }`. Current responses use `{ detail }`, so the two must be reconciled before the frontend depends on either.

---

## Storage

Switching drivers requires only `STORAGE_DRIVER` and the S3 variables. The adapter keeps the same signatures for `writeFile`, `readFile`, `deleteFile`, `renameFile`, `copyTemplate`, and `listTemplates`.

Behavioral differences to keep in mind:

- `ensureProjectDir` is a no-op on S3.
- `renameFile` on S3 is a copy followed by a delete and is not atomic. A failure between the two steps can leave both keys. `CopyObject` also has a 5 GB single-request limit.
- `deleteFile` on fs swallows all errors. On S3, `DeleteObject` succeeds for missing keys.
- S3 `get` maps `NoSuchKey` to `Error("File not found")`. Callers must check the message string, not an error code.

Uploads write bytes before inserting the DB row. Any process that checks for orphans in that window can delete a file that is about to be recorded. See Known Issues.

---

## Real-Time Sync

Clients connect to `/api/ws` with `token` and `project` query parameters. The server verifies the JWT and adds the socket to a per-project set. The server broadcasts `asset.updated` after asset writes.

Message format:

```json
{ "event": "asset.updated", "data": { "assetId": 1, "virtual_path": "..." }, "ts": 1700000000000 }
```

Reauthentication flow:

1. After 80% of `JWT_TTL`, the server sends `{ "type": "reauth_required" }`.
2. The client obtains a fresh token and sends `{ "type": "reauth", "token": "..." }`.
3. The server replies `reauth_ok` or `reauth_rejected`.

Close codes: `4000` for missing parameters and `4001` for failed verification. Clients should reconnect with a fresh token after any close.

---

## Background Jobs

### Orphan cleanup (`src/cleanup.js`)

Runs every `CLEANUP_INTERVAL_MS`. The timer is unref'd so it does not block process exit. Each sweep:

1. Lists stored objects per project and deletes any that have no matching asset row.
2. Checks asset rows for missing files and removes stale rows.

This job currently has defects that can delete live data. Do not run it against production data until the fixes in Known Issues are merged.

---

## Audit Log

The `audit(action, entityType)` middleware wraps `res.json` and writes one row per response with status below 400 and an authenticated user. It stores method and path in `meta`, plus the client IP. Query recent entries at `GET /api/me/audit`.

Limitations: only `res.json` is hooked, so routes that use `res.send` or `res.end` are not audited. The insert is synchronous and runs on the request path. No retention policy is implemented.

---

## Testing

| Suite | Scope |
|---|---|
| `test/projects.test.js` | Project API behavior |
| `test/s3-adapter.test.js` | Upload, read, and list against `s3rver` |

Run with `npx vitest run`. The S3 suite needs the env values in `vitest.config.js`, which point at a local `s3rver` on port 9421 (**TBD**: confirm the port does not collide with other local services in CI).

The S3 test uses a shared bucket with no per-test cleanup. Add cleanup or a fresh bucket per suite. Tests should also exercise the adapter functions directly rather than the raw SDK, including missing-key errors and pagination with `limit: 2` over five objects.

### Load test

```bash
BASE_URL=http://localhost:8080/api CONCURRENCY=20 DURATION_S=30 node scripts/loadtest.js
```

The script registers a user per worker, then loops through create project, write asset text, read asset text, and delete project. It reports RPS, error rate, and average latency. It assumes asset ID `1` and template ID `1` exist. Run it against a seeded staging environment only.

---

## Deployment

```bash
# Local verification
npm install && npx vitest run

# Load test against local stack
docker compose up -d
BASE_URL=http://localhost:8080/api node scripts/loadtest.js

# Staging
fly launch --no-deploy
fly volumes create data -r iad
fly deploy

# Verify
curl -sf https://omega-template-api.fly.dev/api/health
```

Notes:

- The fs driver needs a persistent volume (`data`) mounted at `STORAGE_ROOT`. Without it, files are lost on redeploy.
- Set `STORAGE_DRIVER=s3` if running multiple instances, since fs storage is local to one machine.
- The WebSocket client set is in memory. Broadcasts reach only clients connected to the same instance, so multi-instance deployments need a shared pub/sub layer (roadmap).
- `nginx.conf` must forward WebSocket upgrade headers for `/api/ws`. **TBD**: confirm.

---

## Security

- JWT verification with enforced issuer and audience
- Path-traversal guard on asset paths
- IDOR and SSRF protections on webhooks
- Security headers: `nosniff`, `DENY` framing, strict referrer policy, restricted permissions, `no-store` cache
- Null-byte stripping and a 4096-character cap on sanitized strings
- Configurable CORS with credentials enabled
- Rate limiting via Redis

Known gaps: the WebSocket token is passed in the query string, which can appear in proxy and access logs. Helmet is listed in dependencies alongside the manual header middleware, so confirm they do not conflict.

---

## Roadmap (v2, about 3 days)

| Item | Status |
|---|---|
| S3 adapter | Implemented (full switch) |
| WebSocket sync | Implemented. Multi-instance fan-out not yet built. |
| Audit log | Implemented |
| Git versioning | Not started |
| Security headers | Implemented. Listed as v2 in the checklist. |
| CORS config | Implemented |
| i18n errors | Not started |
| CDN for static | Not started |

The production checklist in the project notes lists items 1 to 7 as done and items 8 to 15 as v2. Update that table as each item lands.

---

## Known Issues

These are ordered by severity.

1. **Cleanup deletes live files (critical).** The second phase of `sweep()` calls `deleteFile` on every asset row, which removes the underlying file on each run. Replace it with an existence check (`fs.access` or S3 `HeadObject`) that does not delete.
2. **Stale-row detection never fires.** `deleteFile` on fs swallows errors, and S3 `DeleteObject` does not fail on missing keys. The code also checks `e.code === "S3_NOT_FOUND"`, but the S3 driver throws a plain `Error` without a code. Fixing item 1 resolves this too.
3. **Sweeper races uploads (high).** `writeFile` runs before the DB insert. A sweep in that gap treats the new file as an orphan. Skip files modified within a grace period, or insert the row before writing.
4. **`jwt` is not imported in `ws.js` (high).** The connection handler and reauth handler both call `jwt.verify` without importing `jsonwebtoken`. Add `import jwt from "jsonwebtoken";`.
5. **Template IDs are unstable (medium).** `listTemplates` assigns IDs by directory index. Adding or removing a template changes IDs for existing projects. Store template IDs explicitly, or key templates by name.
6. **Error mapping relies on strings (medium).** The controller checks `e.message.includes("not found")`. Introduce typed errors (`S3NotFoundError`, `S3TransientError`) as discussed in the review notes.
7. **WebSocket token in URL (medium).** Move the token to the first message or a subprotocol, and redact the query string in logs.
8. **Audit gaps (medium).** Hook `res.send` and `res.end` as well, or use the `finish` event. Consider moving inserts off the request path.
9. **Missing imports in snippets (low).** The asset controller snippets use `db`, `checkQuota`, and `safePath` without importing them. Verify the real file has these imports.
10. **Load test defects (low).** It assumes fixed IDs and has inconsistent timing. Its `performance` global is available in Node 16 and later, so no import is needed on a current Node version.
11. **Dead import (low).** `cleanup.js` imports `projectDir` but does not use it.

---

## Handover

### Current status

- Items 1 to 7 of the production checklist: done, per project notes
- Items 8 to 15: v2 roadmap, about 3 days of work
- Known issues 1 to 4 block safe production use. Fix them before enabling the cleanup job against real data.

### Corrections to earlier review notes

The earlier review notes contained errors that should not be carried forward:

- `wss.close()` in the `ws` library v8 does not return a promise. It accepts a callback. Use `wss.close(cb)` and wrap it in a promise if you need to await it.
- The load test does not need to import `performance` on current Node versions.
- The review notes did not flag the cleanup deletion defect (Known Issue 1). That was an oversight.

### Access and secrets

Fill in before handover:

- Repository owner and access list: **TBD**
- Fly.io app and organization: **TBD**
- S3 bucket owner and IAM policy: **TBD**
- Secret store for `JWT_SECRET` and AWS credentials: **TBD**
- Redis host and ownership: **TBD**

Rotate any credentials that were pasted into chat or committed to the repository.

### Operational runbook

- **Health check**: `GET /api/health`. Alert on non-200 responses.
- **Logs**: pino-http structured logs. Search for `[cleanup]` lines to track sweeps.
- **Backups**: `scripts/backup.sh` (**TBD**: confirm schedule and restore test).
- **Cleanup job**: disable by setting a very large `CLEANUP_INTERVAL_MS` until Known Issue 1 is fixed.
- **Restoring a database**: run the orphan sweep only after confirming the restored DB matches the storage contents.

### Decisions needed

- Confirm whether production will use fs or S3. Multi-instance deployments require S3 and a pub/sub layer for WebSocket fan-out.
- Choose a retention period for the audit table.
- Decide whether to add a grace period to the sweeper or reorder writes.
- Decide the canonical error format (`{ code, message, details? }` is recommended).

### Handover sign-off

- [ ] Known issues 1 to 4 fixed and tested
- [ ] Test suite passes in CI
- [ ] Load test run on staging with fixed IDs
- [ ] Secrets rotated and stored in the secret manager
- [ ] Owner and access list recorded
- [ ] Runbook reviewed by the incoming owner

Items marked **TBD** in this document were not present in the code shared in this conversation, so they need confirmation against the repository before this document is published.
