.DEFAULT_GOAL := help

TOOLS := imagegen-harness-tools:local
BROWSER := imagegen-harness-browser:local
RUN := docker run --rm --init --network none --user $(shell id -u):$(shell id -g) \
	-v "$(CURDIR):/work:ro" -v /work/node_modules
PNPM := $(RUN) $(TOOLS) pnpm

.PHONY: help tools browser check test test-e2e verify lint typecheck format previews check-context

help:  ## Show the available commands
	@awk -F ':.*## ' '/^[a-z-]+:.*## / {printf "  %-20s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

tools:
	docker build -q --target tools -t $(TOOLS) .

browser:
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

test-e2e: browser  ## Run desktop and phone browser tests
	mkdir -p playwright-report
	$(RUN) -v "$(CURDIR)/playwright-report:/work/playwright-report" \
		-e PLAYWRIGHT_HTML_OUTPUT_DIR=/work/playwright-report/gallery $(BROWSER) pnpm test:e2e --output=/tmp/results

previews: browser  ## Rebuild the design gallery thumbnails
	$(RUN) -v "$(CURDIR)/designs/previews:/work/designs/previews" $(BROWSER) pnpm designs:previews

verify: check check-context test-e2e  ## Run all checks and browser tests
