# Load Testing

This API uses JWT auth (`POST /api/auth/register` / `POST /api/auth/login`), not OAuth client credentials.

## Default (recommended): per-VU JWT

Use one user/token per VU to avoid shared-state/quota collisions.

- Register once per VU, cache token in module scope.
- Tag auth requests (`endpoint:auth`) so API thresholds exclude auth noise.
- For runs longer than JWT TTL, re-login when near expiry.

Ready-to-run script: `tests/load/api.js`.

```bash
k6 run tests/load/api.js --env BASE_URL=http://localhost:8080/api --env VUS=10 --env DURATION=30s
```

## Patterns

| Scenario | Pattern |
|---|---|
| Health/read-only smoke | fixed token / no auth endpoint |
| Shared-state load | setup() registers one user |
| Isolated user load (default for this API) | per-VU register + cached token |

## CI gate

`.github/workflows/load-test.yml` starts the API, runs k6, and fails on threshold breach (non-zero exit).

## OAuth / xk6 (only if auth model changes)

If this API moves to OAuth2 client credentials or needs cross-VU token cache / custom signing, use an xk6 extension or pre-minted tokens. Do not hardcode secrets; pass via `--env` / CI secrets.

## Local quick check

```bash
node --env-file-if-exists=.env src/index.js
curl -sf http://localhost:8080/api/health
k6 run tests/load/api.js --env BASE_URL=http://localhost:8080/api
```
