import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import manifest from "../package.json" with { type: "json" };

test("nvm and the test runner use the Node major required by the project", () => {
  const major = readFileSync(
    new URL("../.nvmrc", import.meta.url),
    "utf8",
  ).trim();
  expect(major).toBe(manifest.engines.node);
  expect(process.versions.node.split(".")[0]).toBe(major);
});
