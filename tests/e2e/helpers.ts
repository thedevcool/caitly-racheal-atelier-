import { expect, type Page } from "@playwright/test";

export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "";
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "";

/** Collect console errors and page exceptions; assert none at the end. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

export async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Enter the atelier" }).click();
  await expect(page.getByRole("heading", { name: /Good to see you/ })).toBeVisible();
}

/**
 * A made-up visitor address for one test. Briefs are limited to 5 per address
 * per hour, and every test runs from the same machine, so each test that sends
 * briefs uses its own (the local server reads it from x-forwarded-for; on
 * Vercel the platform sets that header, so visitors can't).
 */
export const visitorHeaders = () => ({
  "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`,
});
