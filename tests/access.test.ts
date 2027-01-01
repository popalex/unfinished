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

test.each([
  "compose.yaml",
  "compose.yaml:compose.dev.yaml",
  "compose.yaml:compose.e2e.yaml",
])("checks all profiles in %s", (files) => {
  execFileSync("./scripts/check-ports.sh", {
    env: {
      ...process.env,
      COMPOSE_DISABLE_ENV_FILE: "1",
      COMPOSE_PROJECT_NAME: "access-test",
      COMPOSE_FILE: files,
    },
  });
});

test("the browser suite uses the production target with a dedicated local tag", () => {
  const config: unknown = JSON.parse(
    compose("-f", "compose.yaml", "-f", "compose.e2e.yaml"),
  );
  expect(config).toMatchObject({
    services: {
      web: {
        build: { target: "production" },
        image: "imagegen-harness-e2e-web:local",
        pull_policy: "never",
      },
    },
  });
  expect(config).not.toHaveProperty("services.tailscale");
  expect(config).toHaveProperty("services.web.volumes", [
    expect.objectContaining({
      type: "volume",
      source: "media",
      target: "/media",
    }),
  ]);
});

test.each([
  "compose.yaml",
  "compose.yaml:compose.dev.yaml",
  "compose.yaml:compose.e2e.yaml",
])("only web mounts private media in %s", (files) => {
  const args = files.split(":").flatMap((file) => ["-f", file]);
  const config: unknown = JSON.parse(
    compose("--profile", "tailscale", ...args),
  );
  expect(config).toHaveProperty(
    "services.web.environment.MEDIA_ROOT",
    "/media",
  );
  expect(config).toHaveProperty(
    "services.web.volumes",
    expect.arrayContaining([
      expect.objectContaining({
        source: "media",
        target: "/media",
        type: "volume",
      }),
    ]),
  );
  expect(config).toHaveProperty(
    "services.web.healthcheck.test",
    expect.arrayContaining([expect.stringContaining("/api/health/ready")]),
  );
  expect(config).toHaveProperty("volumes.media.name", "access-test_media");
  for (const service of ["db", "migrate", "tailscale"]) {
    expect(config).not.toHaveProperty(
      `services.${service}.volumes`,
      expect.arrayContaining([expect.objectContaining({ source: "media" })]),
    );
  }
});
