.PHONY: dev test load deploy backup health

dev:
	node --watch src/index.js

test:
	npx vitest run

load:
	node scripts/loadtest.js

deploy:
	fly deploy

backup:
	sh scripts/backup.sh

health:
	curl -sf localhost:8080/api/health | jq .
