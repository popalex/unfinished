import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

const repo = "ghcr.io/example/unfinished-imagegen";
const tag = "0123456789ab";

function run(
  mode: string,
  image = "",
  envFile = "",
  dirty = false,
  failure: "none" | "push" | "missing-jq" = "none",
) {
  return spawnSync(
    "bash",
    [
      "-c",
      `
    set -eu
    script=$PWD/scripts/push-imagegen.sh
    tmp=$(mktemp -d)
    trap 'rm -rf -- "$tmp"' EXIT
    cd "$tmp"
    printf 'services:\\n  web:\\n    image: example\\n' > compose.yaml
    printf '%s\\n' "$SETTINGS" > .env
    if [[ -z $IMAGEGEN_IMAGE ]]; then unset IMAGEGEN_IMAGE; fi
    git() {
      case "$1" in
        rev-parse) echo '0123456789ab' ;;
        status) if [[ $DIRTY == yes ]]; then echo " M worker/handler.py"; fi ;;
        *) exit 1 ;;
      esac
    }
    docker() {
      if [[ $1 == compose ]]; then command docker "$@"; return; fi
      echo "$*"
      if [[ $FAIL == push ]]; then return 19; fi
      while [[ $# -gt 1 ]]; do
        if [[ $1 == --metadata-file ]]; then
          printf '{"containerimage.digest":"sha256:%064d"}' 0 > "$2"
          return
        fi
        shift
      done
      exit 1
    }
    export -f git docker
    if [[ $FAIL == missing-jq ]]; then
      ln -s /bin/bash "$tmp/bash"
      PATH="$tmp" "$script" "$MODE"
    else
      "$script" "$MODE"
    fi
  `,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        COMPOSE_FILE: "compose.yaml",
        COMPOSE_PROJECT_NAME: "publish-test",
        MODE: mode,
        IMAGEGEN_IMAGE: image,
        SETTINGS: envFile,
        DIRTY: dirty ? "yes" : "no",
        FAIL: failure,
      },
    },
  );
}

test("previews the configured tag without building or printing other settings", () => {
  const preview = run(
    "imagegen-tags",
    "",
    `IMAGEGEN_IMAGE="${repo}" # builder\nOTHER=private`,
  );
  expect(preview.status, preview.stderr).toBe(0);
  expect(preview.stdout).toBe(`${repo}:${tag}\n`);
  expect(preview.stderr).not.toContain("private");
});

test("publishes only the worker commit tag and prints the digest", () => {
  const push = run("push-imagegen", repo, "IMAGEGEN_IMAGE=example/other");
  expect(push.status, push.stderr).toBe(0);
  expect(
    push.stdout
      .split("\n")[1]
      ?.replace(/--metadata-file \S+/, "--metadata-file FILE"),
  ).toBe(
    `buildx build --platform linux/amd64 --tag ${repo}:${tag} --metadata-file FILE --push worker`,
  );
  expect(push.stdout).not.toContain("latest");
  expect(push.stdout).toContain(`${repo}@sha256:${"0".repeat(64)}`);
});

test("marks worker edits and propagates a failed push without claiming a digest", () => {
  const push = run("push-imagegen", repo, "", true, "push");
  expect(push.status).toBe(19);
  expect(push.stdout).toContain(`${repo}:${tag}-dirty`);
  expect(push.stdout).not.toContain("@sha256:");
});

test("checks for jq before starting the build", () => {
  const push = run("push-imagegen", repo, "", false, "missing-jq");
  expect(push.status).toBe(1);
  expect(push.stderr).toContain("Install jq");
  expect(push.stdout).not.toContain("buildx");
});

test.each([
  "registry:5000/team/worker",
  "docker.io/user/image",
  "ghcr.io/team/my__image",
])("accepts an explicit repository %s", (image) => {
  const preview = run("imagegen-tags", image);
  expect(preview.status, preview.stderr).toBe(0);
  expect(preview.stdout).toBe(`${image}:${tag}\n`);
});

test.each([
  "",
  repo + ":latest",
  repo + "@sha256:bad",
  "https://example.org/name",
  "-bad/image",
  "registry/worker",
  "ghcr.io/team/a..b",
  "ghcr.io/team/a.-b",
  "ghcr.io/team/a___b",
  "registry:65536/worker",
  "registry:0/worker",
])("rejects an invalid destination before preview or publish", (image) => {
  for (const mode of ["imagegen-tags", "push-imagegen"]) {
    const result = run(mode, image);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("IMAGEGEN_IMAGE");
    expect(result.stdout).toBe("");
  }
});
