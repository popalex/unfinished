.DEFAULT_GOAL := help

TOOLS := imagegen-harness-tools:local
BROWSER := imagegen-harness-browser:local
RUN := docker run --rm --init --network none --user $(shell id -u):$(shell id -g) \
	-v "$(CURDIR):/work:ro" -v /work/node_modules
PNPM := $(RUN) $(TOOLS) pnpm

.PHONY: help tools browser check test test-e2e verify lint typecheck format previews check-context

help:  ## Show the available commands
	@awk -F ':.*## ' '/^[a-z0-9-]+:.*## / {printf "  %-20s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

node_modules:
	mkdir -p node_modules

tools: | node_modules
	docker build -q --target tools -t $(TOOLS) .

browser: | node_modules
	docker build -q --target browser -t $(BROWSER) .

check: tools  ## Check formatting, lint, types and unit tests
	$(PNPM) check

test: tools  ## Run Vitest
	$(PNPM) test

lint: tools  ## Check formatting and lint
	$(PNPM) format:check
	$(PNPM) lint

typecheck: tools  ## Check TypeScript
	$(PNPM) typecheck

format: tools  ## Apply Prettier to the working tree
	docker run --rm --network none --user $(shell id -u):$(shell id -g) \
		-v "$(CURDIR):/work" -v /work/node_modules $(TOOLS) pnpm format

check-context:  ## Verify Docker excludes secrets and local stores
	./scripts/check-build-context.sh

.PHONY: test-app test-gallery
test-e2e: test-gallery test-app  ## Run all desktop and phone browser tests

test-app: browser  ## Test the standalone server on a disposable network
	./scripts/test-app.sh $(BROWSER)

test-gallery: browser  ## Test the offline design studies
	mkdir -p playwright-report
	$(RUN) -v "$(CURDIR)/playwright-report:/work/playwright-report" \
		-e PLAYWRIGHT_HTML_OUTPUT_DIR=/work/playwright-report/gallery $(BROWSER) pnpm test:e2e --output=/tmp/results

previews: browser  ## Rebuild the design gallery thumbnails
	$(RUN) -v "$(CURDIR)/designs/previews:/work/designs/previews" $(BROWSER) pnpm designs:previews

verify: check check-context test-e2e  ## Run all checks and browser tests

.PHONY: dev up-dev up build check-ports down status logs ps
export COMPOSE_FILE := compose.yaml
dev up-dev: export COMPOSE_FILE := compose.yaml:compose.dev.yaml

check-ports:  ## Reject published ports and host networking
	./scripts/check-ports.sh

dev: prepare-stack  ## Start the Next.js dev server with hot reload
	docker compose up --build --attach web

up-dev: prepare-stack  ## Start development in the background
	docker compose up --build --wait --wait-timeout 120

up: prepare-stack  ## Build and start the production server
	docker compose up --build --wait --wait-timeout 120

build: check-ports  ## Build the standalone production image
	docker compose build web

down:  ## Stop the project and preserve named volumes
	docker compose --profile '*' down

ps: status

status:  ## Show running services and health
	docker compose --profile '*' ps -a

logs:  ## Follow the Next.js logs
	docker compose logs -f web

.PHONY: setup-tailscale down-tailscale prepare-stack

prepare-stack: check-ports
	@services=$$(docker compose config --services) || exit 1; \
	if ! echo "$$services" | grep -qx tailscale; then \
		docker compose --profile tailscale stop tailscale; \
	fi

setup-tailscale: check-ports  ## Start the private proxy and show its sign-in link
	./scripts/setup-tailscale.sh

down-tailscale:  ## Stop the proxy and keep its identity
	docker compose --profile tailscale stop tailscale
