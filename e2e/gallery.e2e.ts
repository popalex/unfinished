import { expect, test, type Page } from "@playwright/test";

const gallery = new URL("../designs/index.html?gallery", import.meta.url).href;
const names = [
  "Lightbox",
  "Field notes",
  "Branches",
  "Split view",
  "Cover story",
  "The deck",
  "Palette",
  "Viewfinder",
  "Chat",
  "Workbench",
];

async function checkLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true);
  await page.goto(gallery);
});

test("shows all ten thumbnails and wraps navigation in both directions", async ({
  page,
}) => {
  await checkLayout(page);
  await expect(page.locator("img")).toHaveCount(10);
  await page.locator("a.study").first().click();
  await page.getByLabel("Previous design").click();
  await expect(page).toHaveTitle(/Workbench/);
  await page.getByLabel("Next design").click();
  await expect(page).toHaveTitle(/Lightbox/);
  await page.getByLabel("All designs").click();
  await expect(page).toHaveURL(gallery);
});

for (const name of names) {
  test(`${name} supports selecting, inspecting, opening originals and editing`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page
      .getByRole("link", { name: new RegExp(name) })
      .first()
      .click();
    await expect(page).toHaveTitle(new RegExp(name));
    await checkLayout(page);
    const prompt = page.getByRole("textbox", { name: "Edit prompt" });
    await expect(prompt).not.toHaveValue("");
    await prompt.fill("Make it snowy. Keep the red door.");
    if (name === "The deck") {
      await page.getByLabel("Flip card").click();
      await expect(page.getByText(/Draw four versions/)).toBeVisible();
      await page.getByLabel("Next image").click();
      await page.getByLabel("Next image").click();
      await page.getByLabel("Next image").click();
    } else {
      await page
        .getByRole("button", { name: /Select image 1,/ })
        .last()
        .click();
    }
    await expect(page.locator("form label")).toContainText("Editing image 1");
    await expect(prompt).toHaveValue("Make it snowy. Keep the red door.");
    await page.getByLabel("Enlarge image").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("img")).toHaveAttribute(
      "src",
      "assets/cabin-1.webp",
    );
    await page.keyboard.press("Escape");
    const popup = page.context().waitForEvent("page");
    await page.getByLabel("Open original in new tab").click();
    const original = await popup;
    await expect(original).toHaveURL(/assets\/cabin-1\.webp$/);
    await original.close();
    if (name === "Workbench")
      await page.getByRole("button", { name: "4", exact: true }).click();
    await page.locator("form button").click();
    await expect(dialog).toContainText("Keep the red door.");
    await expect(dialog.getByRole("img")).toHaveCount(
      name === "Workbench" ? 4 : 1,
    );
    await dialog.getByRole("button", { name: "Edit First snow" }).click();
    await expect(page.locator("form label")).toContainText("Editing image 3");
    await expect(prompt).toBeFocused();
    expect(errors).toEqual([]);
  });
}

test("moves the divider and switches the original", async ({ page }) => {
  await page.getByText("Split view", { exact: false }).first().click();
  const slider = page.getByRole("slider");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  await page.getByRole("button", { name: "Use selection as original" }).click();
  await expect(page.locator(".base-name")).toHaveText("First snow");
  await expect(page.locator("form label")).toContainText("image 1");
});

test("hides the magazine type for a clean cover", async ({ page }) => {
  await page.getByText("Cover story", { exact: false }).first().click();
  await page.getByRole("checkbox").uncheck();
  await expect(page.locator(".ink")).toBeHidden();
});

test("adds a swatch and a detail to the draft", async ({ page }) => {
  await page.getByText("Palette", { exact: false }).first().click();
  await page.getByRole("button", { name: "Add #25455a" }).click();
  await page.getByRole("button", { name: "+ Pine trees" }).click();
  await expect(page.getByRole("textbox")).toHaveValue(
    /Add #25455a. Pine trees\.$/,
  );
});
