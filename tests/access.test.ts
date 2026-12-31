import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import serve from "../tailscale/serve.json" with { type: "json" };

function compose(...args: string[]) {
  return execFileSync(
    "docker",
    ["compose", ...args, "config", "--format", "json"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        COMPOSE_DISABLE_ENV_FILE: "1",
        COMPOSE_PROJECT_NAME: "access-test",
        COMPOSE_PROFILES: "",
      },
    },
  );
}

test("private access requires an explicit profile", () => {
  const config: unknown = JSON.parse(compose());
  expect(config).toHaveProperty("services.web");
  expect(config).not.toHaveProperty("services.tailscale");
});

test("Serve forwards HTTPS privately and keeps its identity separate", () => {
  expect(JSON.parse(compose("--profile", "tailscale"))).toMatchObject({
    services: {
      tailscale: {
        environment: {
          TS_USERSPACE: "true",
          TS_STATE_DIR: "/var/lib/tailscale",
          TS_SERVE_CONFIG: "/config/serve.json",
        },
        volumes: [
          { source: "tailscale-state", target: "/var/lib/tailscale" },
          { target: "/config", read_only: true },
        ],
      },
    },
  });
  expect(serve).toEqual({
    TCP: { "443": { HTTPS: true } },
    Web: {
      "${TS_CERT_DOMAIN}:443": {
        Handlers: { "/": { Proxy: "http://web:3000" } },
      },
    },
    AllowFunnel: {},
  });
});

test.each(["compose.yaml", "compose.yaml:compose.dev.yaml"])(
  "checks all profiles in %s",
  (files) => {
    execFileSync("./scripts/check-ports.sh", {
      env: {
        ...process.env,
        COMPOSE_DISABLE_ENV_FILE: "1",
        COMPOSE_PROJECT_NAME: "access-test",
        COMPOSE_FILE: files,
      },
    });
  },
);
