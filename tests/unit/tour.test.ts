import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { answer, CATS, GUIDE } from "@/lib/guide";
import { TOUR } from "@/lib/tour";

const root = path.join(__dirname, "../..");
/** The page file a path is served from (admin pages live in the (panel) group). */
const pageFor = (p: string) =>
  p === "/"
    ? "app/page.tsx"
    : p.startsWith("/admin")
      ? existsSync(path.join(root, `app${p}/page.tsx`)) // pages outside the panel, like the Umi app
        ? `app${p}/page.tsx`
        : `app/admin/(panel)${p.slice("/admin".length)}/page.tsx`
      : p.startsWith("/work/")
        ? "app/work/[room]/page.tsx"
        : `app${p}/page.tsx`;

describe("Umi's tour", () => {
  it("has unique step ids", () => {
    expect(new Set(TOUR.map((s) => s.id)).size).toBe(TOUR.length);
  });

  it("starts in the admin, visits the public site, and ends at the bulb", () => {
    expect(TOUR[0].path).toBe("/admin");
    expect(TOUR.some((s) => s.path === "/")).toBe(true);
    expect(TOUR.at(-1)?.target).toContain("[data-tour-bulb]");
  });

  it("only goes to pages that exist", () => {
    for (const s of TOUR.filter((t) => t.path))
      expect(existsSync(path.join(root, pageFor(s.path!))), `${s.id}: ${s.path}`).toBe(true);
  });

  it("keeps every step short enough for a phone card", () => {
    for (const s of TOUR) {
      expect(s.title.length, s.id).toBeLessThanOrEqual(40);
      expect(s.text.length, s.id).toBeLessThanOrEqual(220);
    }
  });
});

describe("Umi's guidebook", () => {
  it.each([
    ["how do I change my prices?", "prices"],
    ["upload a reel", "video"],
    ["how can I reply to a client brief", "enquiries"],
    ["add my instagram", "socials"],
    ["replace the sample pictures", "replace"],
    ["make a word gold italic", "words"],
    ["hide a room", "hide-room"],
    ["hide a piece", "hide"],
    ["add a new piece", "add-work"],
    ["I'm not getting the emails", "email"],
    ["show me the tour again", "tour"],
    ["Lumière Glow video", "video"],
    ["how do I translate to korean", "korean"],
    ["can you make me a new hero picture", "umi-picture"],
    ["help me draft a reply to this client", "umi-reply"],
    ["download a spreadsheet of enquiries", "csv"],
    ["change the big picture at the top", "hero-picture"],
    ["send clients a thank you email", "thanks-email"],
    ["what does whatsapp show when I share my site", "google"],
  ])("answers %j with %s", (q, id) => {
    expect(answer(q)?.id).toBe(id);
  });

  it("admits when it doesn't know", () => {
    expect(answer("what's the weather")).toBeNull();
    expect(answer("   ")).toBeNull();
  });

  it("groups every topic, and gives every answer Show me how and Take me there", () => {
    const cats = new Set(CATS.map((c) => c.id));
    for (const g of GUIDE) {
      expect(cats.has(g.cat), g.id).toBe(true);
      // every answer offers both (the tour topic's "Show me how" is Replay the tour)
      expect(g.link, `${g.id} has Take me there`).toBeTruthy();
      if (g.id !== "tour") expect(g.how?.length, `${g.id} has Show me how`).toBeGreaterThan(0);
    }
    expect(GUIDE.length).toBeGreaterThanOrEqual(30);
  });

  it("walkthroughs start on a real page and stay short", () => {
    for (const g of GUIDE.filter((e) => e.how)) {
      const how = g.how!;
      expect(how[0].path, `${g.id} starts somewhere`).toMatch(/^\/admin/);
      expect(new Set(how.map((s) => s.id)).size, `${g.id} step ids`).toBe(how.length);
      expect(how.length, g.id).toBeLessThanOrEqual(6);
      for (const s of how) {
        if (s.path) expect(existsSync(path.join(root, pageFor(s.path))), `${g.id}: ${s.path}`).toBe(true);
        expect(s.target?.length, `${g.id}/${s.id} points at something`).toBeGreaterThan(0);
        expect(s.title.length, `${g.id}/${s.id}`).toBeLessThanOrEqual(40);
        expect(s.text.length, `${g.id}/${s.id}`).toBeLessThanOrEqual(220);
      }
    }
  });

  it("links only to admin pages that exist", () => {
    for (const g of GUIDE.filter((e) => e.link)) {
      const href = g.link!.href;
      expect(existsSync(path.join(root, pageFor(href))), `${g.id}: ${href}`).toBe(true);
    }
  });
});
