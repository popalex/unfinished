import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

function setup(host: string, dev = true, profile = "") {
  return spawnSync(
    "bash",
    [
      "-c",
      `
    docker() {
      case "$*" in
        'compose config --environment'|'compose config --services')
          command docker "$@" ;;
        'compose --profile tailscale up -d tailscale')
          command docker compose --profile tailscale config --format json |
            jq -r '.services.tailscale.environment.TS_HOSTNAME, .services.web.environment.DEV_HOST' ;;
        'compose --profile tailscale stop tailscale') echo stopped ;;
        'compose --profile tailscale ps -q tailscale') echo proxy ;;
        'inspect --format {{.State.StartedAt}} proxy') echo today ;;
        'inspect --format {{.State.Health.Status}} proxy')
          if [[ -f $HOME/ready ]]; then echo healthy; else echo starting; fi ;;
        'logs --since today proxy') echo 'https://login.tailscale.com/a/test-only' ;;
        *) echo "Unexpected command" >&2; return 1 ;;
      esac
    }
    sleep() { touch "$HOME/ready"; }
    export -f docker sleep
    export HOME=$(mktemp -d)
    trap 'rm -f "$HOME/ready" "$HOME/.env" "$HOME/compose.yaml"; rmdir "$HOME"' EXIT
    script=$PWD/scripts/setup-tailscale.sh
    if [[ $# == 0 ]]; then
      cp compose.yaml "$HOME/"
      printf 'DEV_HOST=%s\\n' "$DEV_HOST" > "$HOME/.env"
      unset DEV_HOST COMPOSE_DISABLE_ENV_FILE
      export COMPOSE_FILE=compose.yaml
      cd "$HOME"
    fi
    "$script" "$@"
  `,
      "setup",
      ...(dev ? ["--dev"] : []),
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        COMPOSE_DISABLE_ENV_FILE: "1",
        COMPOSE_PROJECT_NAME: "proxy-test",
        COMPOSE_FILE: "compose.yaml:compose.dev.yaml",
        COMPOSE_PROFILES: profile,
        DEV_HOST: host,
      },
    },
  );
}

test("standalone setup reads the device label from .env without the dev override", () => {
  const result = setup("image-dev.example.ts.net", false);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("image-dev\nnull");
  expect(result.stdout).toContain("sign-in link");
  expect(result.stdout).not.toContain("Serve is ready");
});

test("development waits for readiness after showing the sign-in link", () => {
  const result = setup("image-dev.example.ts.net");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("image-dev\nimage-dev.example.ts.net");
  expect(result.stdout).toContain("Serve is ready");
  expect(result.stdout).toContain("https://image-dev.example.ts.net");
});

test.each(["", "assets.net"])(
  "Docker-only development stops the proxy for %s",
  (host) => {
    const result = setup(host);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("stopped");
  },
);

test("an explicit profile without DEV_HOST still starts Tailscale", () => {
  const result = setup("", true, "tailscale");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Serve is ready");
});

test.each([
  "https://name.example.ts.net",
  "invalid_name.example.ts.net",
  "name.example.ts.net:443",
])("rejects malformed DEV_HOST %s before starting the proxy", (host) => {
  const result = setup(host);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("DEV_HOST");
  expect(result.stdout).toBe("");
});
