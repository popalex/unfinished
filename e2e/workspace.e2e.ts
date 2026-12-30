import { expect, test } from "@playwright/test";

const workspace = new URL("../designs/index.html", import.meta.url).href;

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true);
  await page.goto(workspace);
});

test("starts in Chat and keeps the selected print and prompt across all three views", async ({
  page,
}) => {
  const views = page.getByRole("group", { name: "Workspace view" });
  const prompt = page.getByRole("textbox", { name: "Edit prompt" });
  await expect(views.getByRole("button", { pressed: true })).toHaveText("Chat");
  await page
    .getByRole("button", { name: /Select image 2,/ })
    .last()
    .click();
  const draft = "Keep the red door.\nMake it snow. <sunset>";
  await prompt.fill(draft);
  for (const name of ["Lightbox", "Palette", "Chat"]) {
    await views.getByRole("button", { name }).click();
    await expect(views.getByRole("button", { pressed: true })).toHaveText(name);
    await expect(page.locator("form label")).toContainText("Editing image 2");
    await expect(prompt).toHaveValue(draft);
    if (name === "Lightbox")
      await expect(
        page.getByLabel("View print").getByRole("img"),
      ).toHaveAttribute("src", "assets/cabin-2.webp");
  }
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("dialog")).toContainText("Your edit to image 2");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "All designs" }).click();
  await page.getByRole("link", { name: "Workspace", exact: true }).click();
  await expect(page).toHaveTitle(/^Chat/);
});

test("keyboard view changes preserve an empty draft and Palette additions", async ({
  page,
}) => {
  const prompt = page.getByRole("textbox");
  await prompt.clear();
  await page
    .getByRole("button", { name: "Chat", exact: true })
    .press("ArrowLeft");
  await expect(prompt).toHaveValue("");
  await expect(page.getByRole("button", { name: "Palette" })).toBeFocused();
  await page.getByRole("button", { name: "+ Full moon" }).click();
  await page.getByRole("button", { name: "Lightbox" }).click();
  await expect(prompt).toHaveValue("Full moon.");
  await expect(page.locator("form label")).toContainText("Editing image 3");
  await page.getByRole("button", { name: "Preview edit" }).click();
  await expect(page.getByRole("dialog")).toContainText("Full moon.");
});

test("uses the device theme until an explicit choice and remembers it after reload", async ({
  page,
}) => {
  const theme = page.locator("body");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(theme).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(theme).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.reload();
  await expect(theme).toHaveAttribute("data-theme", "dark");
  await expect(
    page.getByRole("button", { name: "Switch to light mode" }),
  ).toBeVisible();
});

test("supports both modes in every view with storage disabled", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  const prompt = page.getByRole("textbox");
  await prompt.fill("Leave the night sky alone.");
  for (const name of ["Chat", "Lightbox", "Palette"]) {
    await page
      .getByRole("group", { name: "Workspace view" })
      .getByRole("button", { name })
      .click();
    const body = page.locator("body");
    const initial = await body.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(body).toHaveCSS("color-scheme", "dark");
    await expect(body).not.toHaveCSS("background-color", initial);
    await expect(prompt).toHaveValue("Leave the night sky alone.");
    await page.getByRole("button", { name: "Switch to light mode" }).click();
    await expect(body).toHaveCSS("background-color", initial);
  }
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.locator("body")).toHaveCSS("color-scheme", "dark");
});
