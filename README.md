# omega-template-api

Reusable Node.js/Express REST API template for template-based projects, per-project file assets, JWT auth, audit logging, WebSocket events, Prometheus metrics, and FS/S3 storage.

**Status:** v1.4 hardened template (tests passing: 2 files, 11 tests). This README is the handover source of truth; items marked **TBD** need environment/owner confirmation.

## What’s included

- **Auth:** JWT (`iss/aud/exp`) register/login, `requireAuth`.
- **Projects/assets:** per-user project CRUD, asset upload/text/raw/read/delete/rename, quota checks.
- **Storage adapter:** `fs` (default) or `s3` (`STORAGE_DRIVER`), path-traversal guard, S3 list pagination.
- **Realtime:** WebSocket `/api/ws` (optional token auth, subscribe/reauth, per-project rooms, ping/pong, backpressure).
- **Audit:** mutation audit rows + `GET /api/me/audit`.
- **Observability:** `/api/health`, `/api/ready`, `/api/metrics` (Prometheus text; JSON via `?format=json`).
- **Ops:** cleanup sweeper (orphan/stale reconciliation with grace period), graceful shutdown, Docker/Fly/nginx, Prometheus/Grafana/alerting templates.
- **Tests:** Vitest + supertest + s3rver adapter tests.

## Quick start

```bash
pnpm install
# Android/Termux (node-gyp not on pnpm PATH): manual rebuild may be needed
# (cd node_modules/.pnpm/better-sqlite3@*/node_modules/better-sqlite3 && npm run install)
# (cd node_modules/.pnpm/esbuild@*/node_modules/esbuild && node install.js)

cp .env.example .env
pnpm run test
pnpm run dev
```

Smoke:
```bash
curl -sf http://localhost:8080/api/health
curl -sf http://localhost:8080/api/metrics | head
```

## API (current)

| Method | Path | Auth | Notes |
|---|---|---:|---|
| GET | `/api/health` | no | liveness + DB check |
| GET | `/api/ready` | no | readiness |
| GET | `/api/metrics` | no | Prometheus text (`?format=json` for JSON) |
| POST | `/api/auth/register` | no | returns `{token,user}` |
| POST | `/api/auth/login` | no | returns `{token,user}` |
| GET | `/api/me` | yes | current user |
| GET | `/api/me/audit` | yes | last 50 audit rows |
| GET | `/api/templates` | yes | list templates |
| GET | `/api/templates/:name` | yes | template detail |
| POST | `/api/projects` | yes | create project (audited) |
| GET | `/api/projects` | yes | list projects |
| GET | `/api/projects/:id` | yes | get project |
| DELETE | `/api/projects/:id` | yes | delete project (audited) |
| GET | `/api/projects/:id/assets` | yes | list assets |
| POST | `/api/projects/:id/assets` | yes | upload asset (`multipart/form-data`, `file`, `virtual_path`) |
| GET | `/api/projects/:id/assets/:assetId` | yes | download bytes |
| PATCH | `/api/projects/:id/assets/:assetId` | yes | rename/type update |
| DELETE | `/api/projects/:id/assets/:assetId` | yes | delete (audited) |
| GET/PUT | `/api/projects/:id/assets/:assetId/text` | yes | read/write text (PUT audited) |
| PUT | `/api/projects/:id/assets/:assetId/raw` | yes | replace raw bytes |
| WS | `/api/ws?token=...&project=...` | optional | events; also supports `{type:"subscribe"}` / `{type:"reauth"}` |

Error shape: `{ code, message, requestId, details? }`.

## Configuration

See `.env.example`. Key vars:

| Var | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | listen port |
| `JWT_SECRET` | dev default | **set in prod** |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `OmegaApi` / `OmegaClient` | JWT claims |
| `JWT_TTL` | `604800` | token TTL (s) |
| `STORAGE_DRIVER` | `fs` | `fs` or `s3` |
| `STORAGE_ROOT` | `./storage` | fs root |
| `S3_*` / `AWS_*` |  | S3 config |
| `MAX_PROJECT_BYTES` | `52428800` | per-project quota |
| `CLEANUP_INTERVAL_MS` | `3600000` | sweeper interval (0 disables) |
| `CLEANUP_GRACE_MS` | `300000` | orphan grace period |
| `CORS_ORIGIN` | `http://localhost:3000` | allowed origin |

## Tests / load

```bash
pnpm run test
# local node load (no k6 required)
node --env-file-if-exists=.env src/index.js &
until curl -sf http://localhost:8080/api/health >/dev/null; do sleep 0.2; done
BASE_URL=http://localhost:8080/api CONCURRENCY=10 DURATION_S=15 node scripts/loadtest.js
kill %1

# k6 (if installed)
k6 run tests/load/api.js --env BASE_URL=http://localhost:8080/api --env VUS=10 --env DURATION=30s
```

## Deploy

```bash
docker compose up --build
# fly
fly launch --no-deploy
fly volumes create data -r iad
fly deploy
```

## Handover

### Verified
- [x] Vitest passing (2 files / 11 tests)
- [x] FS + S3 adapter paths implemented
- [x] WS + metrics + audit + cleanup + graceful shutdown
- [x] Scaffold script generated (`scaffold.sh`)

### Before production (TBD / do next)
- [ ] Set real `JWT_SECRET` in secret manager (rotate any dev secrets).
- [ ] Decide storage: `fs` (single node + volume) or `s3` (multi-instance).
- [ ] Run load test on staging and record baseline (RPS, p95, error %).
- [ ] Confirm Redis/rate-limit strategy for production (currently in-memory limiter; deps present).
- [ ] Review Dependabot alerts and update dependency pins/lockfile.
- [ ] Confirm backup/restore runbook (`scripts/backup.sh`) against real volume/DB.
- [ ] Wire Grafana/Prometheus scrape in target environment (`/api/metrics`).

### Known gaps / notes
- Webhook delivery is implemented as utility (`src/webhooks.js`) but webhook CRUD routes are not exposed yet.
- Prometheus metrics are hand-rolled text (no `prom-client`).
- WS fan-out is single-process memory (use pub/sub for multi-instance).
- Cleanup uses existence checks + grace period; still validate against real S3/FS lifecycle before enabling in prod.
- On Android/Termux, `better-sqlite3` may require manual rebuild (`npm run install` in the package).

## Repo map

See `docs/OPERATIONS.md`, `docs/LOAD_TESTING.md`, `docs/ALERTING.md`, and `infra/grafana/README.md` for ops/monitoring details.
