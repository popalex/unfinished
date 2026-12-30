import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";

const folder = new URL("../designs/", import.meta.url);
await mkdir(new URL("previews/", folder), { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1344, height: 840 },
    deviceScaleFactor: 0.75,
  });
  await page.goto(new URL("index.html?gallery", folder).href);
  const links = await page
    .locator("a.study")
    .evaluateAll((items) =>
      items.filter((a) => a instanceof HTMLAnchorElement).map((a) => a.href),
    );
  for (const link of links) {
    await page.emulateMedia({
      colorScheme:
        new URL(link).searchParams.get("study") === "lightbox"
          ? "dark"
          : "light",
    });
    await page.goto(link);
    const key = await page.locator("body").getAttribute("class");
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.screenshot({
      path: fileURLToPath(new URL(`previews/${key}.jpg`, folder)),
      quality: 86,
    });
  }
} finally {
  await browser.close();
}
