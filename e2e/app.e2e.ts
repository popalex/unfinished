import { expect, test } from "@playwright/test";

test("the private server returns an uncached health response", async ({
  request,
}) => {
  const response = await request.get("/api/health/live");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({ status: "ok" });
});

test("loads the cabin studies and local artwork", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Cabin studies" }),
  ).toBeVisible();
  const prints = page.getByRole("img", { name: /Mountain cabin, print/ });
  await expect(prints).toHaveCount(4);
  for (const print of await prints.all()) {
    await print.scrollIntoViewIfNeeded();
    await expect(print).toHaveJSProperty("naturalWidth", 1536);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
