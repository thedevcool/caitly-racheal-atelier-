import { test as base } from "@playwright/test";
import { visitorHeaders } from "./helpers";

/**
 * Every test is its own visitor (see visitorHeaders) and starts as a returning visitor (and an owner who has had the tour) in this session who has already
 * seen every page, so neither the name intro nor the first-visit assembly
 * runs and nothing is in flight while tests click and measure.
 * (The intro and the assembly are covered in home.spec.ts with fresh contexts.)
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.setExtraHTTPHeaders(visitorHeaders()); // its own visitor, for the briefs-per-hour limit
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem("atelier-intro", "1");
        sessionStorage.setItem("atelier-seen", JSON.stringify("*"));
        localStorage.setItem("atelier-tour-done", "1"); // Umi's tour doesn't start by itself
        sessionStorage.setItem("umi-opened", "1"); // nor the Umi app's opening screen
        localStorage.setItem("umi-intro-seen", "1"); // or its intro cards
      } catch {}
    });
    await provide(page);
  },
});
export { expect } from "@playwright/test";
