import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { expect, test } from "vitest";

test.each(["ps", "network", "volume", "image"])(
  "leaves an existing Docker project alone on a %s match",
  (resource) => {
    const result = spawnSync(
      "bash",
      [
        "-c",
        `
    docker() {
      case "$1 $2" in
        'compose --profile') printf '%s' '{"services":{"web":{}}}' ;;
        'compose down'|'compose up') echo 'unexpected mutation' >&2; return 1 ;;
        *) if [[ $1 == "$RESOURCE" ]]; then echo in-use; fi ;;
      esac
    }
    export -f docker
    ./scripts/with-test-stack.sh ./scripts/test-app.sh unused
  `,
      ],
      { env: { ...process.env, RESOURCE: resource }, encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Refusing to reuse");
    expect(result.stderr).not.toContain("unexpected mutation");
  },
);

test("the app suite reuses both builds and cleans up after a failed test", () => {
  const result = spawnSync(
    "bash",
    [
      "-c",
      `
    docker() {
      case "$1 $2" in
        'compose --profile') printf '%s' '{"services":{"web":{}}}' ;;
        'compose up'|'compose down') echo "$*" ;;
        'run --rm') echo "$*"; return 17 ;;
      esac
    }
    export -f docker
    ./scripts/with-test-stack.sh ./scripts/test-app.sh browser-test-image
  `,
    ],
    { encoding: "utf8" },
  );
  expect(result.status, result.stderr).toBe(17);
  expect(result.stdout).toMatch(/compose up .*--no-build --pull never web/);
  expect(result.stdout).toMatch(
    /run --rm .*--pull never .*browser-test-image pnpm test:e2e/,
  );
  expect(result.stdout.trim().endsWith("compose down --volumes")).toBe(true);
});

test.each(["test-app", "test-database", "test-storage"])(
  "%s rejects direct invocation before calling Docker",
  (script) => {
    const result = spawnSync(
      "bash",
      [
        "-c",
        `
      docker() { echo "unexpected Docker call" >&2; return 1; }
      export -f docker
      ./scripts/$1.sh browser-test-image
    `,
        "check",
        script,
      ],
      {
        env: { ...process.env, COMPOSE_PROJECT_NAME: "development" },
        encoding: "utf8",
      },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("isolated project");
    expect(result.stderr).not.toContain("unexpected Docker call");
  },
);

test.each([0, 23])(
  "keeps credentials until Compose exits with status %i, then removes them",
  (status) => {
    const result = spawnSync(
      "bash",
      [
        "-c",
        `
      docker() {
        case "$1 $2" in
          'compose --profile') printf '%s' '{"services":{"web":{}}}' ;;
          'compose down')
            [[ -s $COMPOSE_ENV_FILES ]] || return 42
            echo "$COMPOSE_ENV_FILES"
            return "$DOWN_STATUS" ;;
        esac
      }
      export -f docker
      ./scripts/with-test-stack.sh true
    `,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, DOWN_STATUS: String(status) },
      },
    );
    expect(result.status, result.stderr).toBe(status);
    expect(result.stdout.trim()).toMatch(/\/\.env\.database$/);
    expect(existsSync(result.stdout.trim())).toBe(false);
  },
);
