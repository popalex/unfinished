import { expect, test } from "@playwright/test";

test("compares the four marks offline in both themes", async ({ page }) => {
  await page.context().setOffline(true);
  await page.goto(
    new URL("../designs/identity/index.html", import.meta.url).href,
  );
  for (const name of ["Light mode", "Dark mode"]) {
    await expect(page.getByRole("group", { name })).toBeVisible();
  }
  const options = page.getByRole("button");
  await expect(options).toHaveCount(4);
  for (const option of await options.all()) {
    await option.click();
    await expect(page.getByRole("button", { pressed: true })).toHaveCount(1);
    await expect(option).toHaveAttribute("aria-pressed", "true");
    const symbol = await option.locator("use").getAttribute("href");
    const previews = page.locator(".logo use");
    await expect(previews).toHaveCount(2);
    for (const preview of await previews.all()) {
      await expect(preview).toHaveAttribute("href", symbol ?? "");
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
