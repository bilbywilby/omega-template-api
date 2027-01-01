.PHONY: dev test load deploy backup health

dev:
	node --watch src/index.js

test:
	npx vitest run

load:
	node scripts/loadtest.js

k6:
	k6 run tests/load/api.js --env BASE_URL=$${BASE_URL:-http://localhost:8080/api} --env VUS=$${VUS:-10} --env DURATION=$${DURATION:-30s}

deploy:
	fly deploy

backup:
	sh scripts/backup.sh

health:
	curl -sf localhost:8080/api/health | jq .
