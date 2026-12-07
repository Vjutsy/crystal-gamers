# Own-server deploy (docs/deploy.md).
# Dev machine: `make build`, commit build/. Server (repo checkout): `make deploy` or `make up`.
PORT ?= 2567
COMPOSE := PORT=$(PORT) docker compose

.PHONY: help build image up down restart deploy logs ps health playtest-log check-build

help: ## Show these commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-13s %s\n", $$1, $$2}'

build: ## (dev machine, needs pnpm) Build client + server into build/ — commit it
	VITE_SERVER_URL=same-origin pnpm --filter @cg/client build
	pnpm --filter @cg/server build --standalone
	rm -rf build
	mkdir -p build/public
	cp apps/server/dist/index.js apps/server/dist/index.js.map build/
	cp -R apps/client/dist/. build/public/
	@du -sh build

check-build:
	@test -f build/index.js || { echo "build/ is missing: run 'make build' on a dev machine and commit it"; exit 1; }

image: check-build ## Pack build/ into the image (no compiling)
	$(COMPOSE) build

up: check-build ## Re-pack the image from build/ and start in the background
	$(COMPOSE) up -d --build

down: ## Stop and remove the container
	$(COMPOSE) down

restart: ## Restart without rebuilding
	$(COMPOSE) restart

deploy: ## Pull main, re-pack the image from build/, restart, check health
	git pull --ff-only
	@$(MAKE) --no-print-directory up
	docker image prune -f
	@sleep 3
	@$(MAKE) --no-print-directory health

logs: ## Follow the server log
	$(COMPOSE) logs -f --tail=100

ps: ## Container status (and health)
	$(COMPOSE) ps

health: ## Ask the running server /health
	@curl -fsS http://127.0.0.1:$(PORT)/health && echo

playtest-log: ## Save PLAYTEST lines to playtest.log (then: pnpm --filter @cg/server report playtest.log)
	$(COMPOSE) logs --no-color --no-log-prefix game | grep '^PLAYTEST ' > playtest.log
	@wc -l playtest.log
