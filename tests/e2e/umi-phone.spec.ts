import { expect, test } from "./fixtures";
import { ADMIN_EMAIL, ADMIN_PASSWORD, signIn } from "./helpers";

/**
 * The Umi app on a phone: tapping around (the menu, Tools, the history,
 * Appearance, a chat) never pulls the keyboard up. Only tapping into the
 * message box (or a suggestion card, which starts a message) does.
 */
test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, "needs ADMIN_EMAIL and E2E_ADMIN_PASSWORD");

const box = (page: import("@playwright/test").Page) => page.getByRole("textbox", { name: "Ask Umi" });
const typing = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.activeElement?.id === "sg-q");

test("on a phone, nothing but the message box brings the keyboard up", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  await signIn(page);
  await page.goto("/admin/chat");
  await expect(box(page)).toBeVisible();
  expect(await typing(page)).toBe(false); // opening the app

  // the menu: open, close with ×, open, close by tapping outside
  const menu = page.getByRole("button", { name: "Your chats" });
  await menu.click();
  await expect(page.getByRole("link", { name: /New chat/ })).toBeVisible();
  expect(await typing(page)).toBe(false);
  await expect(page.getByRole("button", { name: "Close your chats" })).toBeInViewport();
  await page.getByRole("button", { name: "Close your chats" }).click();
  await expect(page.getByRole("link", { name: /New chat/ })).toBeHidden();
  expect(await typing(page)).toBe(false);
  await menu.click();
  await page.locator(".ua-scrim").click({ position: { x: 360, y: 400 } });
  await expect(page.getByRole("link", { name: /New chat/ })).toBeHidden();
  expect(await typing(page)).toBe(false);

  // Tools: open, switch Appearance twice, close by tapping outside, open and close again
  const tools = page.getByRole("button", { name: "Tools" });
  await tools.click();
  await expect(page.getByRole("menu")).toBeVisible();
  expect(await typing(page)).toBe(false);
  await page.getByRole("menuitem", { name: /Appearance/ }).click();
  await page.getByRole("menuitem", { name: /Appearance/ }).click();
  await page.getByRole("menuitem", { name: /Appearance/ }).click(); // back to Match my phone
  await expect(page.getByRole("menuitem", { name: /Notifications/ })).toBeVisible();
  expect(await typing(page)).toBe(false);
  // tap outside the menu (on the title), never on something that does a thing
  await page.locator(".ua-title h1").click();
  await expect(page.getByRole("menu")).toBeHidden();
  expect(await typing(page)).toBe(false);
  await tools.click();
  await tools.click();
  await expect(page.getByRole("menu")).toBeHidden();
  expect(await typing(page)).toBe(false);

  // tapping the message box does bring it up (that's what she wants)
  await box(page).click();
  expect(await typing(page)).toBe(true);
  await box(page).fill("How do I set my prices?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Turn on Published and tap Save package.")).toBeVisible();

  // a new chat, then back to that one from the history: no keyboard either way
  await expect(page).toHaveURL(/\/admin\/chat\?c=/, { timeout: 10000 });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await menu.click();
  const fresh = page.getByRole("link", { name: /New chat/ });
  await expect(fresh).toBeInViewport();
  await fresh.click();
  await expect(page).toHaveURL(/\/admin\/chat$/);
  await expect(
    page.getByRole("heading", { name: /Good (morning|afternoon|evening)|Still up|Hello/ }),
  ).toBeVisible();
  expect(await typing(page)).toBe(false);
  await menu.click();
  const old = page.getByRole("link", { name: /How do I set my prices\?/ }).first();
  await expect(old).toBeInViewport();
  await old.click();
  await expect(page).toHaveURL(/\/admin\/chat\?c=/);
  await expect(page.getByText("Turn on Published and tap Save package.")).toBeVisible();
  expect(await typing(page)).toBe(false);
  await menu.click();
  await expect(fresh).toBeInViewport();
  await fresh.click();
  await expect(page).toHaveURL(/\/admin\/chat$/);

  // a suggestion card starts a message, so the box is ready to finish it
  await page.getByRole("button", { name: /Hooks for a UGC ad/ }).click();
  await expect(box(page)).toHaveValue(/hooks for a UGC ad/);
  await expect.poll(() => typing(page)).toBe(true);
});

test("on a phone, the bulb's guide in the admin doesn't bring the keyboard up either", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phones only");
  await signIn(page);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Open your guide" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await typing(page)).toBe(false);
});

test("on a computer, the message box is ready to type in straight away", async ({ page, isMobile }) => {
  test.skip(isMobile, "computers only");
  await signIn(page);
  await page.goto("/admin/chat");
  await expect.poll(() => typing(page)).toBe(true);
});
