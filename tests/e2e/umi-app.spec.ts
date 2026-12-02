import { test as plain } from "@playwright/test";
import { expect, test } from "./fixtures";
import { ADMIN_EMAIL, ADMIN_PASSWORD, signIn } from "./helpers";

/** The Umi app (/chat): signed-in only, installable, with chat history and Tools. */
test.describe.configure({ mode: "serial" });
test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, "needs ADMIN_EMAIL and E2E_ADMIN_PASSWORD");

test("/chat asks her to sign in, then opens the Umi app", async ({ page }) => {
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/admin\/login\?.*%2Fadmin%2Fchat/);
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Enter the atelier" }).click();
  await expect(page).toHaveURL(/\/admin\/chat$/);
  await expect(page.getByRole("heading", { name: "Umi", exact: true })).toBeVisible();
});

test("it installs as “Umi”, with its own manifest and icons", async ({ page, request }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/umi.webmanifest");
  const manifest = await (await request.get("/umi.webmanifest")).json();
  expect(manifest).toMatchObject({ short_name: "Umi", start_url: "/admin/chat", display: "standalone" });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
});

test("a chat is saved to her history, and reopens as it was", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  const ask = page.getByRole("textbox", { name: "Ask Umi" });
  await ask.fill("How do I set my prices?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  // CI has no AI keys: the guidebook answers
  await expect(page.getByText("Turn on Published and tap Save package.")).toBeVisible();
  // it now has its own address, and it's in the history
  await expect(page).toHaveURL(/\/admin\/chat\?c=/, { timeout: 10000 });
  const url = page.url();
  await page.goto("/admin/chat"); // a new chat
  const burger = page.getByRole("button", { name: "Your chats" });
  if (await burger.isVisible()) await burger.click(); // on a computer the history is always shown
  await expect(page.getByRole("link", { name: /How do I set my prices\?/ }).first()).toBeVisible();
  await page.goto(url);
  await expect(page.getByText("How do I set my prices?").first()).toBeVisible();
  await expect(page.getByText("Turn on Published and tap Save package.")).toBeVisible();
});

test("she can show Umi a picture, and it stays in the chat", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  await page.locator('.sg-ask input[type="file"]').setInputFiles("public/umi/umi-512.png");
  await expect(page.getByRole("img", { name: "The picture you’re sending" })).toBeVisible();
  await page.getByRole("textbox", { name: "Ask Umi" }).fill("What do you think of this?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("img", { name: "The picture you shared" })).toBeVisible();
  // CI has no AI keys: Umi says it can't look yet, kindly
  await expect(page.getByText(/I’d love to see it/)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/chat\?c=/, { timeout: 10000 });
  await page.reload();
  await expect(page.getByRole("img", { name: "The picture you shared" })).toBeVisible();
});

test("the microphone and voice chat show only where they can work", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  await expect(page.getByRole("button", { name: "Add a picture" })).toBeVisible();
  // CI has no AI keys, so there's nobody to talk to yet: no voice chat button
  await expect(page.getByRole("button", { name: "Voice chat with Umi" })).toHaveCount(0);
  // the bulb's chat in the admin can take pictures too
  await page.goto("/admin");
  await page.getByRole("button", { name: "Open your guide" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Add a picture" })).toBeVisible();
});

test("the app is kept on the phone: it opens with no internet, and the guidebook still answers", async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto("/admin/chat");
  // the offline helper installs, then looks after the app's pages
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Umi", exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Umi", exact: true })).toBeVisible();
  // CI has no AI keys, so the guidebook answers: it lives on the phone too
  await page.getByRole("textbox", { name: "Ask Umi" }).fill("How do I set my prices?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Turn on Published and tap Save package.")).toBeVisible();
  await context.setOffline(false);
});

test("Appearance in Tools: Match my phone → Night → Day, remembered on this device", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  const app = page.locator(".admin-root > .ua");
  await expect(app).not.toHaveAttribute("data-look", /./);
  await page.getByRole("button", { name: "Tools" }).click();
  await page.getByRole("menuitem", { name: /Appearance: Match my phone/ }).click();
  await expect(app).toHaveAttribute("data-look", "night");
  await page.reload();
  await expect(page.locator(".admin-root > .ua")).toHaveAttribute("data-look", "night");
  await page.getByRole("button", { name: "Tools" }).click();
  await page.getByRole("menuitem", { name: /Appearance: Night/ }).click();
  await expect(page.locator(".admin-root > .ua")).toHaveAttribute("data-look", "day");
  await page.getByRole("menuitem", { name: /Appearance: Day/ }).click();
  await expect(page.locator(".admin-root > .ua")).not.toHaveAttribute("data-look", /./);
});

test("Tools → Check Umi's helpers says which services work, and why not", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  await page.getByRole("button", { name: "Tools" }).click();
  await page.getByRole("menuitem", { name: /Check Umi’s helpers/ }).click();
  await expect(page.getByText(/Here’s how my helpers are doing/)).toBeVisible({ timeout: 30000 });
  // CI has no AI keys: Claude shows as not set up, with the setting to add
  await expect(page.getByText(/Claude: not set up/)).toBeVisible();
});

test("Tools: My Portfolio opens the admin, CaitlyGen opens her studio", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/chat");
  await page.getByRole("button", { name: "Tools" }).click();
  await expect(page.getByRole("menuitem", { name: /CaitlyGen/ })).toHaveAttribute(
    "href",
    "https://caitlygen.getojaa.com",
  );
  await page.getByRole("menuitem", { name: /My Portfolio/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
  // and the dashboard leads back to the app
  await expect(page.getByRole("link", { name: "✦ Umi app" })).toHaveAttribute("href", "/admin/chat");
});

plain(
  "the app opens with Umi and the tagline, then the intro cards (once), which can be watched again",
  async ({ browser }) => {
    const context = await browser.newContext();
    await context.addInitScript(() => localStorage.setItem("atelier-tour-done", "1"));
    const page = await context.newPage();
    await signIn(page);
    await page.goto("/admin/chat");
    await expect(page.getByRole("status", { name: /Made for you personally, Oméa/ })).toBeVisible();

    const intro = page.getByRole("dialog", { name: /Hi Oméa, I’m Umi/ });
    await expect(intro).toBeVisible({ timeout: 8000 });
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: /Let’s begin/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // not again on the next visit (not even the opening screen, in the same session)…
    await page.reload();
    await page.waitForTimeout(3500);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("status", { name: /Made for you personally/ })).toHaveCount(0);
    // …but any time from Tools
    await page.getByRole("button", { name: "Tools" }).click();
    await page.getByRole("menuitem", { name: /Watch the intro/ }).click();
    await expect(page.getByRole("dialog", { name: /Hi Oméa, I’m Umi/ })).toBeVisible();
    await context.close();
  },
);

test("on her birthday Umi brings a cake: she blows out the candle, then the party and wishes", async ({
  page,
}) => {
  await signIn(page);
  await page.addInitScript(() => {
    localStorage.setItem("umi-intro-seen", "1");
    sessionStorage.setItem("umi-opened", "1");
  });
  await page.goto("/admin/chat?birthday");
  const party = page.getByRole("dialog", { name: "Happy birthday, Oméa" });
  await expect(party).toBeVisible({ timeout: 10_000 });
  await expect(party.getByText(/make a wish/)).toBeVisible();
  await party.getByRole("button", { name: /candle’s flame/ }).click();
  await expect(party.getByText("Today is all about you, Oméa.")).toBeVisible({ timeout: 10_000 });
  // Read it to me: starts (in her tap) and can be stopped
  await party.getByRole("button", { name: "Read it to me" }).click({ timeout: 10_000 });
  await party.getByRole("button", { name: "Stop" }).click();
  await expect(party.getByRole("button", { name: "Read it to me" })).toBeVisible();
  await party.getByRole("button", { name: "Thank you, Umi 💛" }).click({ timeout: 10_000 });
  await expect(party).toHaveCount(0);
  // once a year by itself: it's remembered as seen
  expect(
    await page.evaluate(() => localStorage.getItem(`umi-birthday-seen-${new Date().getFullYear()}`)),
  ).toBe("1");
});
