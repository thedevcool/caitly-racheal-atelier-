import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, signIn, watchErrors } from "./helpers";

/**
 * Umi's tour and guide chat. Uses plain Playwright (not the fixtures), so the
 * tour starts by itself as it does on Caitly's first sign-in.
 */
test.describe.configure({ mode: "serial" });
test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, "needs ADMIN_EMAIL and E2E_ADMIN_PASSWORD");

test("the tour starts on first sign-in, walks the public site, and comes back to the admin", async ({
  browser,
}) => {
  const context = await browser.newContext();
  // keep the public pages still, so the walk is quick (the assembly is tested elsewhere)
  await context.addInitScript(() => sessionStorage.setItem("atelier-seen", JSON.stringify("*")));
  const page = await context.newPage();
  const errors = watchErrors(page);
  await signIn(page);

  const card = page.getByRole("dialog", { name: /I’m Umi/ });
  await expect(card).toBeVisible();
  await expect(page.locator("[data-tour-bulb]")).toHaveClass(/is-fresh/);
  // the page underneath stays usable while Umi talks
  await expect(page.locator(".st")).toHaveCSS("pointer-events", "none");

  // "Let's go" takes her to the public site, with the spotlight on what's explained
  await card.getByRole("button", { name: "Let’s go" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "This is your website" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("dialog", { name: "Your headline" })).toBeVisible();
  await expect(page.locator(".st-spot")).toBeVisible();

  // Back works, and keyboard arrows step too
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "This is your website" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Your headline" })).toBeVisible();

  // walk on, one step at a time, until the tour is back in the admin
  const title = page.locator("#tour-title");
  for (let i = 0; i < 20; i++) {
    await page.locator(".st[data-ready]").waitFor();
    const now = await title.textContent();
    if (now === "Back in your admin") break;
    await page.getByRole("button", { name: "Next" }).click();
    await expect(title).not.toHaveText(now ?? "", { timeout: 15000 });
  }
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("dialog", { name: "Back in your admin" })).toBeVisible();

  // Skip ends it for good on this device; the bulb stops glowing
  await page.getByRole("button", { name: "Skip tour" }).click();
  await expect(page.locator(".st")).toHaveCount(0);
  await expect(page.locator("[data-tour-bulb]")).not.toHaveClass(/is-fresh/);
  await page.reload();
  await expect(page.locator(".st")).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test("the bulb opens Umi's guide: topics, questions in her own words, and the tour replay", async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("atelier-tour-done", "1"));
  const page = await context.newPage();
  await signIn(page);
  await expect(page.locator(".st")).toHaveCount(0); // already had the tour

  await page.getByRole("button", { name: "Open your guide" }).click();
  const chat = page.getByRole("dialog", { name: "Umi" });
  await expect(chat).toBeVisible();

  // a topic
  await chat.getByRole("button", { name: "How do I set my prices?" }).first().click();
  await expect(chat.getByText("Turn on Published and tap Save package.")).toBeVisible();
  await expect(chat.getByRole("link", { name: /Open Packages/ })).toHaveAttribute("href", "/admin/packages");

  // her own words
  await chat.getByRole("textbox", { name: "Ask Umi" }).fill("how do I upload my reel?");
  await chat.getByRole("button", { name: "Ask" }).click();
  await expect(chat.getByText(/Use the current frame/)).toBeVisible();

  // something it doesn't know
  await chat.getByRole("textbox", { name: "Ask Umi" }).fill("what's the weather");
  await chat.getByRole("button", { name: "Ask" }).click();
  await expect(chat.getByText("I don’t know that one yet.", { exact: false })).toBeVisible();

  // Esc closes and gives focus back to the bulb
  await page.keyboard.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open your guide" })).toBeFocused();

  // Replay the tour
  await page.getByRole("button", { name: "Open your guide" }).click();
  await page.getByRole("button", { name: "Replay the tour" }).click();
  await expect(page.getByRole("dialog", { name: /I’m Umi/ })).toBeVisible();
  await context.close();
});
