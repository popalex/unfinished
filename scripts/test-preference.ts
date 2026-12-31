import { chromium, expect } from "@playwright/test";
import { Client } from "pg";

const browser = await chromium.launch();
const admin = new Client({
  host: "db",
  database: "unfinished",
  user: "postgres",
  password: process.env.POSTGRES_PASSWORD,
  connectionTimeoutMillis: 5000,
});

try {
  await admin.connect();
  const page = await browser.newPage({ colorScheme: "light" });
  await page.goto("http://web:3000/");
  const html = page.locator("html");
  const toggle = page.locator(".theme");
  const error = page.locator(".save-error");
  await expect(toggle).toBeEnabled();
  if (process.argv[2] === "save") {
    await expect(html).toHaveAttribute("data-follow-device", "true");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html).toHaveCSS("color-scheme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByRole("button", { name: "Use dark mode" }).click();
    await expect(toggle).toBeEnabled();
    await expect(error).toHaveCount(0);
  } else {
    await expect(html).toHaveCSS("color-scheme", "dark");
    const draft = page.getByRole("textbox", { name: "Message", exact: true });
    await draft.fill("Keep the door");
    await page.route(
      "**/",
      (route) =>
        route.continue({
          postData: JSON.stringify(["invalid", { localKey: "other" }]),
        }),
      { times: 1 },
    );
    await toggle.click();
    await expect(error).toContainText("saving failed");
    await admin.query("REVOKE UPDATE (theme) ON owners FROM unfinished_web");
    const retry = error.getByRole("button", { name: "Retry" });
    await retry.click();
    await expect(toggle).toBeEnabled();
    await expect(error).toContainText("saving failed");
    await expect(html).toHaveCSS("color-scheme", "light");
    await expect(draft).toHaveValue("Keep the door");
    const result = await admin.query(
      "SELECT theme FROM owners WHERE local_key='local'",
    );
    expect(result.rows).toEqual([{ theme: "dark" }]);
    await admin.query("GRANT UPDATE (theme) ON owners TO unfinished_web");
    await admin.query("INSERT INTO owners (local_key) VALUES ('other')");
    await page.route(
      "**/",
      (route) =>
        route.continue({
          postData: JSON.stringify(["light", { localKey: "other" }]),
        }),
      { times: 1 },
    );
    await retry.click();
    await expect(toggle).toBeEnabled();
    await expect(error).toHaveCount(0);
    const other = await admin.query(
      "SELECT theme FROM owners WHERE local_key='other'",
    );
    expect(other.rows).toEqual([{ theme: "system" }]);
    await expect(draft).toHaveValue("Keep the door");
    await page.reload();
    await expect(html).toHaveCSS("color-scheme", "light");
  }
} finally {
  await browser.close();
  await admin.end();
}
