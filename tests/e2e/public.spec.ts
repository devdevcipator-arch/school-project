import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Public site: loads cleanly, follows the design rules, is accessible and fits every screen.

const MARKETING = ["/", "/about", "/contact"];
const PUBLIC = [...MARKETING, "/login", "/signup"];

/** Collects uncaught page errors and console errors while a page is open. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

for (const path of PUBLIC) {
  test.describe(`page ${path}`, () => {
    test("loads with no errors", async ({ page }) => {
      const errors = watchErrors(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });

    test("shows no money amounts and no em-dash", async ({ page }) => {
      await page.goto(path);
      const text = await page.locator("body").innerText();
      expect(text).not.toContain("\u2014");
      expect(text).not.toMatch(/(?:[$\u20A8\u20B9\u20AC\u00A3]|\b(?:Rs\.?|PKR|USD)\s?)\d/);
    });

    test("has no serious accessibility problems", async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
    });

    for (const width of [375, 768, 1440]) {
      test(`fits ${width}px with no sideways scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
      });
    }

    test("uses at most 2 background images", async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const count = await page.evaluate(() => {
        const urls = new Set<string>();
        for (const el of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
          const bg = getComputedStyle(el).backgroundImage;
          for (const m of bg.matchAll(/url\(["']?([^"')]+)/g)) urls.add(m[1]);
        }
        return urls.size;
      });
      expect(count).toBeLessThanOrEqual(2);
    });
  });
}

for (const path of MARKETING) {
  test(`header on ${path}: transparent at the top, a single Login`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    const header = page.locator("header").first();
    const bg = await header.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toMatch(/^(transparent|rgba\(\d+, \d+, \d+, 0\))$/);
    await expect(page.getByRole("link", { name: /^log ?in$/i }).and(page.locator(":visible"))).toHaveCount(1);
  });
}
