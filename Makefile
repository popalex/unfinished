.DEFAULT_GOAL := help

TOOLS := imagegen-harness-tools:local
WORKER_CHECKS := unfinished-worker-checks:local
BROWSER := imagegen-harness-browser:local
MASK_SETTINGS = $(foreach file,$(wildcard .env .env.database),-v /dev/null:/work/$(file):ro)
RUN = docker run --rm --init --network none --user $(shell id -u):$(shell id -g) \
	-v "$(CURDIR):/work:ro" -v /work/node_modules $(MASK_SETTINGS)
PNPM = $(RUN) --pull never $(TOOLS) pnpm

.PHONY: help tools browser check test test-e2e verify lint typecheck format previews check-context

help:  ## Show the available commands
	@awk -F ':.*## ' '/^[a-z0-9-]+:.*## / {printf "  %-20s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

node_modules playwright-report:
	mkdir -p $@

tools: | node_modules  ## Build the Node.js tools image
	docker build --target tools -t $(TOOLS) .

browser: | node_modules  ## Build the Playwright image
	docker build --target browser -t $(BROWSER) .

check: tools  ## Check formatting, lint, types and unit tests
	$(PNPM) check

test: tools  ## Run Vitest
typecheck: tools  ## Check TypeScript

.PHONY: run-format-check run-lint run-typecheck run-test

run-format-check: | node_modules
	$(PNPM) format:check

run-lint: | node_modules
	$(PNPM) lint

typecheck run-typecheck: | node_modules
	$(PNPM) typecheck

test run-test: | node_modules
	$(PNPM) test

lint: tools  ## Check formatting and lint
	$(PNPM) format:check
	$(PNPM) lint

format: tools  ## Apply Prettier to the working tree
	docker run --rm --network none --user $(shell id -u):$(shell id -g) \
		-v "$(CURDIR):/work" -v /work/node_modules $(MASK_SETTINGS) $(TOOLS) pnpm format

check-context:  ## Verify Docker excludes secrets and local stores
	./scripts/check-build-context.sh

.PHONY: build-e2e test-app test-gallery run-app run-gallery

build-e2e build-migrator: export COMPOSE_FILE := compose.yaml:compose.e2e.yaml
build-e2e build-migrator: export COMPOSE_DISABLE_ENV_FILE := 1
build-e2e build-migrator: export COMPOSE_PROFILES :=
.PHONY: build-migrator prepare-postgres migration

migration: tools  ## Generate SQL after editing the database schema
	docker run --rm --network none --user $(shell id -u):$(shell id -g) \
		-v "$(CURDIR):/work" -v /work/node_modules $(MASK_SETTINGS) $(TOOLS) pnpm exec drizzle-kit generate

prepare-postgres:  ## Get the PostgreSQL image for tests
	docker compose pull db

build-migrator:  ## Build the one-shot database migrator for tests
	./scripts/check-ports.sh
	docker compose build migrate

build-e2e:  ## Build the production image for browser tests
	./scripts/check-ports.sh
	docker compose build web

test-e2e: browser prepare-postgres build-migrator build-e2e test-gallery test-app  ## Run all desktop and phone browser tests

test-app: browser prepare-postgres build-migrator build-e2e  ## Test the standalone server on a disposable network
test-gallery: browser  ## Test the offline design studies

test-app run-app: | node_modules playwright-report
	./scripts/with-test-stack.sh ./scripts/test-app.sh $(BROWSER)

test-gallery run-gallery: | node_modules playwright-report
	$(RUN) --pull never -v "$(CURDIR)/playwright-report:/work/playwright-report" \
		-e PLAYWRIGHT_HTML_OUTPUT_DIR=/work/playwright-report/gallery $(BROWSER) pnpm test:e2e --output=/tmp/results

previews: browser  ## Rebuild the design gallery thumbnails
	$(RUN) -v "$(CURDIR)/designs/previews:/work/designs/previews" $(BROWSER) pnpm designs:previews

.PHONY: test-integration test-database run-database run-integration test-storage run-storage
test-integration: test-database test-storage  ## Test migrations, storage and recovery with disposable data

test-storage: prepare-postgres build-migrator build-e2e  ## Check private media and readiness after failures
test-storage run-storage:
	./scripts/with-test-stack.sh ./scripts/test-storage.sh

test-database: browser prepare-postgres build-migrator build-e2e  ## Test migrations and restart with disposable PostgreSQL
run-integration: run-database run-storage

test-database run-database:
	./scripts/with-test-stack.sh ./scripts/test-database.sh $(BROWSER)

verify: check check-context check-worker test-worker runpod-demo test-e2e test-integration  ## Run all checks and browser tests

.PHONY: dev up-dev up build check-ports down status logs ps
export COMPOSE_FILE := compose.yaml
dev up-dev: export COMPOSE_FILE := compose.yaml:compose.dev.yaml

check-ports:  ## Reject published ports and host networking
	./scripts/check-ports.sh

dev: prepare-dev  ## Start the Next.js dev server with hot reload
	./scripts/start-stack.sh --build --attach web web

up-dev: prepare-dev  ## Start development in the background
	./scripts/start-stack.sh --build --wait --wait-timeout 120 web

up: prepare-stack  ## Build and start the production server
	./scripts/start-stack.sh --build --wait --wait-timeout 120

build: check-ports  ## Build the standalone production image
	docker compose build web

down:  ## Stop the project and preserve named volumes
	docker compose --profile '*' down

ps: status

status:  ## Show running services and health
	docker compose --profile '*' ps -a
	@if [ -n "$$(docker compose ps --status running -q web)" ]; then \
		docker compose exec -T web node --input-type=module - < scripts/status.mjs; \
	fi

logs:  ## Follow the Next.js logs
	docker compose logs -f web

.PHONY: setup-tailscale down-tailscale prepare-stack prepare-dev

prepare-dev: check-ports
	./scripts/setup-tailscale.sh --dev

prepare-stack: check-ports
	@services=$$(docker compose config --services) || exit 1; \
	if ! echo "$$services" | grep -qx tailscale; then \
		docker compose --profile tailscale stop tailscale; \
	fi

setup-tailscale: check-ports  ## Start the private proxy and show its sign-in link
	./scripts/setup-tailscale.sh

down-tailscale:  ## Stop the proxy and keep its identity
	docker compose --profile tailscale stop tailscale

.PHONY: check-worker
check-worker:  ## Check the remote worker Dockerfile without downloading models
	docker buildx build --check worker

.PHONY: lock-imagegen build-imagegen
lock-imagegen:  ## Resolve the GPU worker dependencies in Docker
	docker buildx build --platform linux/amd64 --target lock --no-cache-filter resolve --output type=local,dest=worker worker

build-imagegen:  ## Build and smoke-test the GPU worker locally without publishing
	docker buildx build --platform linux/amd64 --load -t unfinished-imagegen:local worker

WORKER = docker run --rm --network none --pull never -v "$(CURDIR)/worker:/work:ro" $(WORKER_CHECKS)

.PHONY: worker-tools test-worker run-worker-lint run-worker-types run-worker-tests run-worker-signature
worker-tools:  ## Build CPU-only Python checks
	docker build -t $(WORKER_CHECKS) -f worker/checks.Dockerfile worker

test-worker: tools worker-tools  ## Test worker startup and authentication without a GPU
	$(MAKE) run-worker-lint run-worker-types run-worker-tests run-worker-signature

run-worker-lint:
	$(WORKER) ruff format --check .
	$(WORKER) ruff check .

run-worker-types:
	$(WORKER) mypy --strict .

run-worker-tests:
	$(WORKER) python -m unittest

run-worker-signature:
	./scripts/check-worker-signature.sh $(TOOLS) $(WORKER_CHECKS)

.PHONY: setup-runpod
setup-runpod:  ## Create a worker key outside the checkout
	./scripts/setup-runpod.sh

.PHONY: runpod-demo runpod-live run-offline-trial
runpod-demo: tools  ## Rehearse generation and editing offline with sample files
runpod-demo run-offline-trial:
	./scripts/runpod-trial.sh offline $(TOOLS)

runpod-live: tools  ## Submit two paid jobs with explicit confirmation
	./scripts/runpod-trial.sh live $(TOOLS)

.PHONY: imagegen-tags push-imagegen
imagegen-tags:  ## Preview the worker image tag without building
push-imagegen:  ## Build and publish the Runpod image to IMAGEGEN_IMAGE
imagegen-tags push-imagegen:
	@./scripts/push-imagegen.sh $@
