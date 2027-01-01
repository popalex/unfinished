import { expect, test, type Page } from "@playwright/test";

async function chooseTheme(page: Page, mode: "light" | "dark") {
  const toggle = page.locator(".theme");
  await expect(toggle).toBeEnabled();
  if ((await page.locator("html").getAttribute("data-theme")) !== mode) {
    await page.getByRole("button", { name: `Use ${mode} mode` }).click();
    await expect(toggle).toBeEnabled();
    await expect(page.locator(".save-error")).toHaveCount(0);
  }
  await expect(page.locator("html")).toHaveCSS("color-scheme", mode);
}

for (const endpoint of ["live", "ready"]) {
  test(`the private server returns an uncached ${endpoint} response`, async ({
    request,
  }) => {
    const response = await request.get(`/api/health/${endpoint}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
  });
}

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

test("keeps the selection and draft across all views and remembers appearance", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  await expect(
    page.getByRole("button", { name: "Chat", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await message.fill("Keep the door");
  await page.getByRole("button", { name: "Lakeside" }).last().click();
  for (const mode of ["dark", "light"] as const) {
    await chooseTheme(page, mode);
    for (const name of ["Lightbox", "Palette", "Chat"]) {
      await page.getByRole("button", { name, exact: true }).click();
      await expect(page.locator("html")).toHaveCSS("color-scheme", mode);
      await expect(page.getByRole("region", { name: "Messages" })).toHaveCSS(
        "background-color",
        mode === "dark" ? "rgb(25, 28, 32)" : "rgb(255, 255, 255)",
      );
      await expect(page.locator("body")).toHaveCSS(
        "color",
        mode === "dark" ? "rgb(246, 245, 240)" : "rgb(32, 39, 40)",
      );
      await expect(page.getByLabel("Edit source")).toHaveValue("Lakeside");
      await expect(message).toHaveValue("Keep the door");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }
  await chooseTheme(page, "dark");
  await page
    .getByRole("button", { name: "Chat", exact: true })
    .press("ArrowLeft");
  await page.getByRole("button", { name: "+ Full moon" }).click();
  await expect(message).toHaveValue("Keep the door, Full moon");
  await page.reload();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
});

test("renders the saved theme for a new browser without JavaScript", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await chooseTheme(page, "light");
  await chooseTheme(page, "dark");
  const fresh = await browser.newPage({
    javaScriptEnabled: false,
    colorScheme: "light",
  });
  try {
    await fresh.goto(page.url());
    await expect(fresh.locator("body")).toHaveCSS(
      "background-color",
      "rgb(25, 28, 32)",
    );
  } finally {
    await fresh.close();
  }
});

test.describe("render queue", () => {
  test.beforeEach(async ({ page }) => {
    const time = new Date("2026-01-01T10:00:00Z");
    await page.clock.install({ time });
    await page.goto("/");
    await page.clock.pauseAt(new Date(time.getTime() + 60000));
  });

  test("accepts, holds and edits follow-ups while the first sample renders", async ({
    page,
  }) => {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    await message.press("Enter");
    await expect(page.locator("form").getByRole("alert")).toContainText(
      "Write a message",
    );
    await message.fill("Night");
    await message.press("Enter");
    await expect(page.getByText("Rendering · 8s left")).toBeVisible();
    await expect(message).toBeFocused();
    await page.clock.fastForward(3000);
    await message.fill("Spring");
    await page.getByRole("button", { name: "Queue", exact: true }).click();
    await expect(page.getByText("Queued 1 · starts in 5s")).toBeVisible();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Edit queued message").fill("Winter");
    await page.clock.fastForward(6000);
    await expect(page.getByText("Editing · on hold")).toBeVisible();
    await expect(
      page.getByText("1 ready · Latest sample Blue hour"),
    ).toBeVisible();
    await message.fill("Keep this draft");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Rendering · 8s left")).toBeVisible();
    await page.clock.fastForward(8000);
    await expect(
      page.getByText("2 ready · Latest sample First snow"),
    ).toBeVisible();
    await expect(message).toHaveValue("Keep this draft");
    await expect(page.getByRole("list", { name: "Render queue" })).toHaveCount(
      0,
    );
  });

  test("leaves room for the source label beside an active queue on small phones", async ({
    page,
  }) => {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    const picker = page.getByLabel("Edit source");
    await message.fill("Night");
    await message.press("Enter");
    await message.fill("Keep the door");
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await expect(picker).toHaveValue("latest");
      const button = page.getByRole("button", { name: "Queue", exact: true });
      await expect(button).toBeInViewport();
      const bottom = await picker.evaluate(
        (el) => el.getBoundingClientRect().bottom,
      );
      expect(
        await button.evaluate((el) => el.getBoundingClientRect().top),
      ).toBeGreaterThanOrEqual(bottom);
    }
    await page.setViewportSize({ width: 320, height: 700 });
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(picker).toHaveValue("missing");
    await picker.selectOption("Blue hour");
    await expect(message).toHaveValue("Keep the door");
  });

  test("keeps a draft tied to its source when the queue changes", async ({
    page,
  }) => {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    const picker = page.getByLabel("Edit source");
    await picker.selectOption("Lakeside");
    for (const prompt of ["Night", "Snow", "Spring", "Summer"]) {
      await message.fill(prompt);
      await message.press("Enter");
    }
    await expect(page.getByText("8s demo · 4 pending")).toBeInViewport();
    await expect(
      page.getByRole("link", { name: "Open Lakeside" }),
    ).toBeVisible();
    await message.fill("Keep the windows");
    await page.getByRole("button", { name: "Remove" }).last().click();
    await message.press("Enter");
    await expect(
      page.getByText("Source canceled. Pick another image for this draft."),
    ).toBeVisible();
    await expect(message).toHaveValue("Keep the windows");
    await picker.selectOption("Wildflowers");
    await message.press("Enter");
    await expect(page.getByText("#5 on Wildflowers")).toBeVisible();
  });

  test("keeps a completed result when Cancel arrives at the deadline", async ({
    page,
  }) => {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    await message.fill("Night");
    await message.press("Enter");
    await page.clock.setSystemTime(new Date("2026-01-01T10:01:08Z"));
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
      page.getByText("1 ready · Latest sample Blue hour"),
    ).toBeVisible();
    await expect(page.getByLabel("Edit source")).toHaveValue("latest");
    await expect(
      page.getByRole("link", { name: "Open Blue hour" }),
    ).toBeVisible();
  });

  test("requires a new source after cancellation and permits removal", async ({
    page,
  }) => {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    for (const prompt of ["Night", "Snow", "Spring"]) {
      await message.fill(prompt);
      await message.press("Enter");
    }
    await page.getByRole("button", { name: "Remove" }).last().click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Source canceled")).toBeVisible();
    await page.getByLabel("Edit source").selectOption("Lakeside");
    await page.getByRole("button", { name: "Use Lakeside instead" }).click();
    await expect(page.getByText("#2 on Lakeside")).toBeVisible();
    await page.clock.fastForward(8000);
    await expect(
      page.getByText("1 ready · Latest sample First snow"),
    ).toBeVisible();
    await expect(page.getByLabel("Edit source")).toHaveValue("Lakeside");
  });
});

test("keeps the mark, views and theme control separate at narrow widths", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Cabin studies | Unfinished");
  const icon = await page
    .locator('link[rel="icon"][type="image/svg+xml"]')
    .first()
    .getAttribute("href");
  expect(icon).toBeTruthy();
  const response = await page.request.get(icon ?? "");
  expect(response.headers()["content-type"]).toContain("image/svg+xml");
  await expect(page.locator("header .brand")).toHaveText("Unfinished");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 369, 370, 375, 390, 600, 601, 850, 851]) {
    await page.setViewportSize({ width, height: 780 });
    const layout = await page.locator("header").evaluate((header) => {
      const [brand, nav, theme] = Array.from(header.children, (el) =>
        el.getBoundingClientRect(),
      );
      return (
        brand &&
        nav &&
        theme &&
        brand.right <= nav.left &&
        nav.right <= theme.left &&
        theme.right <= innerWidth &&
        document.documentElement.scrollWidth <= innerWidth
      );
    });
    expect(layout, `Header at ${width}px`).toBe(true);
  }
});

test("shows the selected detail and keeps the controls clear of the prints", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const detail = page.locator("figure:visible");
  const source = page.getByLabel("Edit source");
  const index = page.getByRole("complementary", { name: "Print index" });
  if (testInfo.project.name === "desktop") {
    await index.getByRole("button", { name: "Wildflowers" }).click();
  } else {
    await page
      .getByRole("button", { name: "Wildflowers", exact: true })
      .click();
  }
  await expect(detail).toContainText("Wildflowers");
  await expect(detail.locator("img")).toHaveAttribute(
    "src",
    "/samples/cabin-2.webp",
  );
  await expect(source).toHaveValue("Wildflowers");
  await page
    .locator(".prints")
    .getByRole("button", { name: "First snow" })
    .click();
  for (const mode of ["light", "dark"] as const) {
    await chooseTheme(page, mode);
    for (const view of ["Chat", "Lightbox", "Palette"]) {
      await page.getByRole("button", { name: view, exact: true }).click();
      await page.mouse.move(0, 0);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
      });
      const bottom = await page
        .locator(".scene")
        .evaluate((node) => node.getBoundingClientRect().bottom);
      const top = await page
        .locator(".compose")
        .evaluate((node) => node.getBoundingClientRect().top);
      expect(bottom, view).toBeLessThan(top);
      await expect(page.getByRole("button", { name: "Send" })).toBeInViewport({
        ratio: 1,
      });
      await testInfo.attach(`${view}-${mode}.jpg`, {
        body: await page.screenshot({
          type: "jpeg",
          quality: 90,
          fullPage: true,
          animations: "disabled",
        }),
        contentType: "image/jpeg",
      });
    }
  }
  await page.getByRole("button", { name: "Vermilion" }).click();
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toHaveValue("Vermilion");
});
