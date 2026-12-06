# Own-server deploy (docs/deploy.md). Run on the server inside the repo checkout.
PORT ?= 2567
COMPOSE := PORT=$(PORT) docker compose

.PHONY: help build up down restart deploy logs ps health playtest-log

help: ## Show these commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-13s %s\n", $$1, $$2}'

build: ## Build the image (client + server)
	$(COMPOSE) build

up: ## Build if needed and start in the background
	$(COMPOSE) up -d --build

down: ## Stop and remove the container
	$(COMPOSE) down

restart: ## Restart without rebuilding
	$(COMPOSE) restart

deploy: ## Pull main, rebuild, restart, check health
	git pull --ff-only
	$(COMPOSE) up -d --build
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
