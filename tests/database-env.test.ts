import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { parseEnv } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";

const root = mkdtempSync(join(tmpdir(), "settings-"));
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("the first startup creates private passwords and reuses them despite conflicting settings", () => {
  mkdirSync(join(root, "scripts"));
  for (const file of [
    "compose.yaml",
    "scripts/start-stack.sh",
    "scripts/database-env.sh",
  ]) {
    copyFileSync(file, join(root, file));
  }
  writeFileSync(
    join(root, ".env"),
    "POSTGRES_PASSWORD=wrong\nAPP_DB_PASSWORD=wrong\nTS_HOSTNAME=test-name\n",
  );
  writeFileSync(
    join(root, "docker"),
    `#!/usr/bin/env bash
set -eu
args=()
while [[ $1 != up ]]; do args+=("$1"); shift; done
PATH="$REAL_PATH" exec docker "\${args[@]}" --profile tailscale config --format json
`,
    { mode: 0o700 },
  );
  const settings = join(root, ".env.database");
  function start(): unknown {
    return JSON.parse(
      execFileSync("./scripts/start-stack.sh", [], {
        cwd: root,
        encoding: "utf8",
        env: {
          NODE_ENV: "test",
          PATH: root + ":" + process.env.PATH,
          REAL_PATH: process.env.PATH,
          POSTGRES_PASSWORD: "wrong-shell",
          APP_DB_PASSWORD: "wrong-shell",
        },
      }),
    );
  }
  const first = start();
  expect(statSync(settings).mode & 0o777).toBe(0o600);
  const values = parseEnv(readFileSync(settings, "utf8"));
  const admin = values.POSTGRES_PASSWORD;
  const app = values.APP_DB_PASSWORD;
  expect(admin).toMatch(/^[a-f0-9]{64}$/);
  expect(app).toMatch(/^[a-f0-9]{64}$/);
  expect(admin).not.toBe(app);
  expect(first).toHaveProperty(
    "services.db.environment.POSTGRES_PASSWORD",
    admin,
  );
  expect(first).toHaveProperty(
    "services.tailscale.environment.TS_HOSTNAME",
    "test-name",
  );
  expect(first).toHaveProperty(
    "services.web.environment.DATABASE_URL",
    `postgresql://unfinished_web:${app}@db:5432/unfinished`,
  );
  expect(start()).toEqual(first);
  writeFileSync(
    settings,
    `POSTGRES_PASSWORD=invalid-sentinel\nAPP_DB_PASSWORD=${app}\n`,
  );
  const result = spawnSync("./scripts/start-stack.sh", [], {
    cwd: root,
    encoding: "utf8",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("POSTGRES_PASSWORD");
  expect(result.stderr).not.toContain("invalid-sentinel");
});
