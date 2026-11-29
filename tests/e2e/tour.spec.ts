import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, signIn, watchErrors } from "./helpers";
import { TOUR } from "../../lib/tour";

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
  // topics come in groups
  await chat.getByRole("button", { name: "Prices", exact: true }).click();
  await chat.getByRole("button", { name: "How do I set my prices?" }).first().click();
  await expect(chat.getByText("Turn on Published and tap Save package.")).toBeVisible();
  await expect(chat.getByRole("link", { name: /Take me there/ }).last()).toHaveAttribute(
    "href",
    "/admin/packages",
  );
  await expect(chat.getByRole("button", { name: /Show me how/ }).last()).toBeVisible();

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

test("Umi can be minimised, and tapping what Umi points to carries the tour on", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page);
  // jump straight to the "Your menu" step
  const menu = TOUR.findIndex((s) => s.id === "menu");
  await page.evaluate((i) => {
    sessionStorage.setItem("atelier-tour", JSON.stringify({ i, paths: {} }));
    dispatchEvent(new Event("atelier-tour"));
  }, menu);
  await page.reload();
  const card = page.getByRole("dialog", { name: "Your menu" });
  await expect(card).toBeVisible();

  // minimise: the card goes, Umi waits in a small bubble; tap it to come back
  await card.getByRole("button", { name: "Minimise the tour" }).click();
  await expect(page.locator(".st-card")).toHaveCount(0);
  const bubble = page.getByRole("button", { name: /Show Umi’s tour/ });
  await expect(bubble).toBeVisible();
  await page.reload(); // stays minimised across pages
  await expect(bubble).toBeVisible();
  await bubble.click();
  await expect(card).toBeVisible();

  // tapping Work in the menu (as Umi says) goes there and moves on by itself
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Work" }).click();
  await expect(page).toHaveURL(/\/admin\/work$/);
  await expect(page.getByRole("dialog", { name: "Work" })).toBeVisible();
  await page.locator(".st[data-ready]").waitFor();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("dialog", { name: "Order and open" })).toBeVisible();

  // tapping a piece opens it, and the tour follows
  await page.locator(".st[data-ready]").waitFor();
  await page.locator(".a-row-link").first().click();
  await expect(page).toHaveURL(/\/admin\/work\/[^/]+$/);
  await expect(page.getByRole("dialog", { name: "The picture or video" })).toBeVisible();
  await context.close();
});

test("Korean lines: she writes English, and can always type the Korean herself", async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("atelier-tour-done", "1"));
  const page = await context.newPage();
  await signIn(page);
  await page.goto("/admin/content");
  const field = page.locator(".a-kofield").filter({ has: page.locator('input[name="contactKorean"]') });
  const english = field.getByRole("textbox", { name: /write it in English/ });
  const hidden = field.locator('input[name="contactKorean"]');
  const before = await hidden.inputValue();
  expect(before).toMatch(/ · /); // "Korean · English"
  await expect(english).toHaveValue(before.split(" · ")[1]);

  // translation is switched off in CI, so it says so and offers the manual way
  await english.fill("let’s make something lovely");
  await expect(field.getByText(/Couldn’t translate just now/)).toBeVisible({ timeout: 10000 });
  await field.getByRole("button", { name: "Type the Korean myself" }).click();
  await field.getByRole("textbox", { name: "Korean", exact: true }).fill("함께 만들어요");
  await expect(hidden).toHaveValue("함께 만들어요 · let’s make something lovely");
  await context.close();
});

test("“Show me how”: Umi walks her through one task on the real screen", async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("atelier-tour-done", "1"));
  const page = await context.newPage();
  await signIn(page);
  await page.getByRole("button", { name: "Open your guide" }).click();
  const chat = page.getByRole("dialog", { name: "Umi" });
  await chat.getByRole("button", { name: "Prices", exact: true }).click();
  await chat.getByRole("button", { name: "How do I set my prices?" }).click();
  await chat.getByRole("button", { name: /Show me how/ }).click();

  // the chat closes, Umi takes her to Packages and points at Edit
  await expect(chat).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/packages$/);
  await expect(page.getByRole("dialog", { name: "Tap Edit" })).toBeVisible();
  await expect(page.locator(".st-count")).toHaveText(/^1 of \d+$/);
  // tapping Edit (as Umi says) opens the form and moves on to the price
  await page.locator(".st[data-ready]").waitFor();
  await page.locator(".a-row-stack .a-btn.ghost").first().click();
  await expect(page.getByRole("dialog", { name: "Your price" })).toBeVisible();
  await expect(page.locator(".st-spot")).toBeVisible();

  // closing a walkthrough doesn't touch the full tour
  await page.getByRole("button", { name: "Skip tour" }).click();
  await expect(page.locator(".st")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("atelier-tour-done"))).toBe("1");
  await context.close();
});

test("“✦ Write with Umi” sits beside text boxes and opens Umi’s chat for that field", async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("atelier-tour-done", "1"));
  const page = await context.newPage();
  await signIn(page);
  await page.goto("/admin/content");
  const write = page.getByRole("button", { name: "✦ Write with Umi for “Headline”" }).first();
  await expect(write).toBeVisible();
  // never offered for a client's own words
  await page.goto("/admin/testimonials");
  await page.getByRole("button", { name: "Add a testimonial" }).click();
  await expect(page.getByRole("button", { name: "✦ Write with Umi for “Their words”" })).toHaveCount(0);

  await page.goto("/admin/content");
  await page
    .getByRole("button", { name: /with Umi/ })
    .first()
    .click();
  const chat = page.getByRole("dialog", { name: "Umi" });
  await expect(chat).toBeVisible();
  // CI has no AI keys, so Umi says so kindly instead of writing
  await expect(chat.getByText(/AI helpers aren’t switched on yet/)).toBeVisible();
  await context.close();
});
