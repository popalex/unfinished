import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

function checkPorts(service: string) {
  return spawnSync("./scripts/check-ports.sh", {
    encoding: "utf8",
    env: {
      ...process.env,
      COMPOSE_FILE: "-",
      COMPOSE_PROJECT_NAME: "port-check",
    },
    input: `services:
  web:
    image: node:26-slim
    expose: ["3000"]
  worker:
    image: node:26-slim
    profiles: [optional]
    ${service}
`,
  });
}

test("allows internal ports on a private bridge", () => {
  const result = checkPorts("network_mode: bridge");
  expect(result.status, result.stderr).toBe(0);
});

test.each([
  'ports: ["3000:3000"]',
  'ports: ["127.0.0.1:3000:3000"]',
  'ports: ["3000"]',
  "ports: [{target: 3000, published: '8080'}]",
  "network_mode: host",
])("rejects %s even in an inactive profile", (service) => {
  const result = checkPorts(service);
  expect(result.status).toBeGreaterThan(0);
  expect(result.stderr).toContain(
    "Published ports or host networking in worker",
  );
});

test("fails if Compose cannot resolve the configuration", () => {
  expect(checkPorts("invalid_key: true").status).toBeGreaterThan(0);
});
