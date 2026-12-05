// The dev-only Counter component gallery (/dev/gallery) loads every section without errors, and the theme and deck
// switches restyle the components without a reload.
import { expect, test } from "@playwright/test";

test("component gallery: every section renders, theme and deck switch live", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/dev/gallery");
  await expect(page.getByRole("heading", { name: "Button", exact: true })).toBeVisible();
  expect(await page.locator(".g-section").count()).toBeGreaterThanOrEqual(40);
  await expect(page.locator(".g-section.is-not-in-design")).toContainText("SPEC-GAP");

  const bar = page.locator(".g-toolbar");
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  expect(await accent()).toBe("#5ee3a1");
  await bar.getByRole("radiogroup", { name: "Theme", exact: true }).getByRole("radio", { name: "Oxblood" }).click();
  expect(await accent()).toBe("#e8b45c");
  await bar.getByRole("radiogroup", { name: "Theme", exact: true }).getByRole("radio", { name: "Ink" }).click();
  expect(await accent()).toBe("#8ab4ff");

  const diamond = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--suit-diamonds").trim());
  const two = await diamond();
  await bar.getByRole("radiogroup", { name: "Deck", exact: true }).getByRole("radio", { name: "Four-colour" }).click();
  expect(await diamond()).not.toBe(two);

  await bar.getByRole("radiogroup", { name: "View", exact: true }).getByRole("radio", { name: "Phone 390" }).click();
  await expect(page.locator(".g-col--desktop")).toHaveCount(0);
  expect(errors).toEqual([]);
});
