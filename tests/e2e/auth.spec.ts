import { expect, test } from "@playwright/test";

// Logged-out visitors never see a portal, and the login form reports bad credentials.

const PORTAL_PAGES = [
  "/principal",
  "/principal/students",
  "/principal/fees",
  "/principal/account",
  "/teacher",
  "/teacher/class-attendance",
  "/teacher/assessments",
  "/student",
  "/student/reports",
  "/student/attendance",
];

for (const path of PORTAL_PAGES) {
  test(`logged-out visit to ${path} goes to /login`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
  });
}

test("login shows an error for a wrong password", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill("nobody-e2e@example.com");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password-123");
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/login/);
});

test("login validates empty fields without calling the server", async ({ page }) => {
  await page.goto("/login");
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator("[aria-invalid=true]").first()).toBeVisible();
});
