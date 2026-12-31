import { expect, test } from "vitest";
import { getDatabaseUrl } from "../src/db/config";

test.each([
  undefined,
  "",
  "http://host",
  "postgres://user:private@host",
  "postgres://user@db/app",
])(
  "invalid database settings identify the field without exposing credentials",
  (value) => {
    expect(() => getDatabaseUrl(value)).toThrow(
      /^Missing or invalid DATABASE_URL$/,
    );
  },
);
test("accepts a Postgres database URL with credentials", () => {
  const url = "postgresql://user:password@db:5432/unfinished";
  expect(getDatabaseUrl(url)).toBe(url);
});
