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
