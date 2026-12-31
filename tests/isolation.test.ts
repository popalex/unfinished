import { spawnSync } from "node:child_process";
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
    ./scripts/test-app.sh unused
  `,
      ],
      { env: { ...process.env, RESOURCE: resource }, encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Refusing to reuse");
    expect(result.stderr).not.toContain("unexpected mutation");
  },
);
