import { beforeEach, describe, expect, it, vi } from "vitest";

/* A tiny in-memory stand-in for the database, just enough for Umi's changes */
const store = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  rooms: [] as Record<string, unknown>[],
  packages: [] as Record<string, unknown>[],
  works: [] as Record<string, unknown>[],
  testimonials: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/db", () => {
  const byId = (list: Record<string, unknown>[], id: unknown) => list.find((x) => x.id === id) ?? null;
  return {
    db: {
      siteSettings: {
        findUniqueOrThrow: async () => store.settings,
        update: async ({ data }: { data: object }) => Object.assign(store.settings, data),
      },
      room: {
        findUnique: async ({ where }: { where: { slug: string } }) =>
          store.rooms.find((r) => r.slug === where.slug) ?? null,
        count: async ({ where }: { where: { NOT: { id: string } } }) =>
          store.rooms.filter((r) => r.visible && r.id !== where.NOT.id).length,
        update: async ({ where, data }: { where: { id: string }; data: object }) =>
          Object.assign(byId(store.rooms, where.id)!, data),
      },
      package: {
        findUnique: async ({ where }: { where: { id: string } }) => byId(store.packages, where.id),
        update: async ({ where, data }: { where: { id: string }; data: object }) =>
          Object.assign(byId(store.packages, where.id)!, data),
      },
      work: {
        findUnique: async ({ where }: { where: { id: string } }) => byId(store.works, where.id),
        findMany: async ({ where }: { where: { roomId: string } }) =>
          store.works
            .filter((w) => w.roomId === where.roomId)
            .sort((a, b) => (a.order as number) - (b.order as number)),
        update: async ({ where, data }: { where: { id: string }; data: object }) =>
          Object.assign(byId(store.works, where.id)!, data),
        findFirst: async ({ where }: { where: { roomId?: string; slug?: string } }) =>
          where.slug
            ? (store.works.find((w) => w.slug === where.slug) ?? null)
            : (store.works
                .filter((w) => w.roomId === where.roomId)
                .sort((a, b) => (b.order as number) - (a.order as number))[0] ?? null),
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const w = { id: `w${store.works.length}`, ...data };
          store.works.push(w);
          return w;
        },
        delete: async ({ where }: { where: { id: string } }) => {
          store.works = store.works.filter((w) => w.id !== where.id);
        },
      },
      media: {
        // "m…" pictures, "v…" videos
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id.startsWith("m")
            ? { id: where.id, kind: "IMAGE", url: `/${where.id}.webp`, alt: "Silk" }
            : where.id.startsWith("v")
              ? { id: where.id, kind: "VIDEO", url: `/${where.id}.mp4`, alt: "" }
              : null,
        update: async () => ({}),
      },
      testimonial: {
        findFirst: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => store.testimonials.push(data),
      },
      $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
    },
  };
});

import { check } from "@/lib/umiApply";
import { targetOf } from "@/lib/umiChanges";

beforeEach(() => {
  store.settings = { heroHeadline: "I breathe *life* into brands.", confirmVisitor: false, instagram: null };
  store.rooms = [
    {
      id: "r1",
      slug: "studio",
      name: "The Studio",
      headline: "Sites that *sell*",
      visible: true,
      chips: ["Web"],
    },
    { id: "r2", slug: "library", name: "The Library", headline: "Quiet", visible: false, chips: [] },
  ];
  store.packages = [
    { id: "p1", name: "UGC pack", priceFrom: "From [your price]", items: [], visible: false },
  ];
  store.works = ["a", "b", "c"].map((id, order) => ({ id, roomId: "r1", title: id.toUpperCase(), order }));
  store.testimonials = [];
});

describe("Umi's changes: checked like the admin forms, and undoable", () => {
  it("puts a painted picture in the hero, showing it beside the old one, and undoes it", async () => {
    store.settings.heroImageId = "m-old";
    const c = await check({ kind: "image", use: "hero", media: "m-new" });
    expect(c.proposal).toMatchObject({
      label: "Hero picture",
      image: { src: "/m-new.webp", was: "/m-old.webp" },
    });
    const undo = await c.run();
    expect(store.settings.heroImageId).toBe("m-new");
    await (await check(undo!)).run();
    expect(store.settings.heroImageId).toBe("m-old");
    await expect(check({ kind: "image", use: "everywhere", media: "m-new" })).rejects.toThrow();
    await expect(check({ kind: "image", use: "hero", media: "nope" })).rejects.toThrow(/picture/);
  });

  it("adds a new piece from a photo she shared, at the end of its room, and Undo removes it", async () => {
    const c = await check({
      kind: "newWork",
      room: "studio",
      media: "m-shared",
      title: "Lumière Glow",
      category: "Beauty",
    });
    expect(c.proposal).toMatchObject({
      label: "New piece in The Studio",
      after: "Lumière Glow · Beauty",
      image: { src: "/m-shared.webp" },
    });
    const undo = await c.run();
    const added = store.works.at(-1)!;
    expect(added).toMatchObject({
      roomId: "r1",
      title: "Lumière Glow",
      slug: "lumiere-glow",
      mediaType: "IMAGE",
      mediaId: "m-shared",
      order: 3,
      visible: true,
      meta: { addedByUmi: true },
    });
    expect(undo).toEqual({ kind: "unaddWork", work: added.id });
    // the chat's snap shows that room's page
    expect(c.proposal.view).toBe("/work/studio");
    await (await check(undo!)).run();
    expect(store.works.map((w) => w.id)).toEqual(["a", "b", "c"]);
  });

  it("adds a video with its poster frame, and never removes pieces it didn't add", async () => {
    const c = await check({
      kind: "newWork",
      room: "studio",
      media: "v-reel",
      poster: "m-frame",
      title: "Morning ritual",
      hook: "I stopped using foundation.",
    });
    expect(c.proposal.image).toEqual({ src: "/m-frame.webp" });
    await c.run();
    expect(store.works.at(-1)).toMatchObject({
      mediaType: "VIDEO",
      posterId: "m-frame",
      hook: "I stopped using foundation.",
    });
    await expect(check({ kind: "unaddWork", work: "a" })).rejects.toThrow(/only undo pieces I added/);
    await expect(check({ kind: "newWork", room: "nowhere", media: "m1", title: "X" })).rejects.toThrow(
      /room/,
    );
    await expect(check({ kind: "newWork", room: "studio", media: "gone", title: "X" })).rejects.toThrow(
      /file/,
    );
  });

  it("knows where each change shows, for the snap, and which changes are alternatives", async () => {
    expect((await check({ kind: "words", field: "heroHeadline", value: "Hello *you*." })).proposal.view).toBe(
      "/",
    );
    expect(
      (await check({ kind: "words", field: "contactHeadline", value: "Let’s talk." })).proposal.view,
    ).toBe("/#commission");
    expect(
      (await check({ kind: "room", room: "studio", field: "headline", value: "New" })).proposal.view,
    ).toBe("/#studio");
    expect(
      (await check({ kind: "setting", field: "seoTitle", value: "Caitly" })).proposal.view,
    ).toBeUndefined();
    const a = { kind: "words", field: "heroHeadline", value: "One" } as const;
    const b = { kind: "words", field: "heroHeadline", value: "Two" } as const;
    expect(targetOf(a)).toBe(targetOf(b));
    expect(targetOf(a)).not.toBe(targetOf({ kind: "words", field: "statement", value: "One" }));
  });

  it("changes a headline, shows before → after, and undoes it", async () => {
    const c = await check({ kind: "words", field: "heroHeadline", value: "Beauty that *moves*." });
    expect(c.proposal).toMatchObject({
      label: "Hero headline",
      before: "I breathe *life* into brands.",
      after: "Beauty that *moves*.",
      preview: true,
      href: "/admin/content",
      input: "heroHeadline",
    });
    const undo = await c.run();
    expect(store.settings.heroHeadline).toBe("Beauty that *moves*.");
    await (await check(undo)).run();
    expect(store.settings.heroHeadline).toBe("I breathe *life* into brands.");
  });

  it("refuses what the forms refuse", async () => {
    await expect(check({ kind: "words", field: "heroHeadline", value: "Half *italic" })).rejects.toThrow(
      /star/,
    );
    await expect(check({ kind: "words", field: "heroCtaPrimary", value: "x".repeat(41) })).rejects.toThrow(
      /40/,
    );
    await expect(check({ kind: "words", field: "heroIntro", value: "  " })).rejects.toThrow(/empty/);
    await expect(check({ kind: "setting", field: "instagram", value: "instagram.com/me" })).rejects.toThrow(
      /https/,
    );
    await expect(check({ kind: "setting", field: "defaultTheme", value: "neon" })).rejects.toThrow();
  });

  it("won't publish a package without a real price, or hide the last room", async () => {
    await expect(check({ kind: "package", pkg: "p1", field: "visible", value: true })).rejects.toThrow(
      /price/,
    );
    await (await check({ kind: "package", pkg: "p1", field: "priceFrom", value: "From $250" })).run();
    await (await check({ kind: "package", pkg: "p1", field: "visible", value: true })).run();
    expect(store.packages[0]).toMatchObject({ priceFrom: "From $250", visible: true });
    await expect(check({ kind: "room", room: "studio", field: "visible", value: false })).rejects.toThrow(
      /one room/,
    );
  });

  it("moves a piece first, and Undo puts it back exactly where it was", async () => {
    const c = await check({ kind: "moveWork", work: "c", to: "first" });
    expect(c.proposal.after).toBe("First in its room");
    const undo = await c.run();
    const order = () =>
      [...store.works].sort((a, b) => (a.order as number) - (b.order as number)).map((w) => w.id);
    expect(order()).toEqual(["c", "a", "b"]);
    await (await check(undo!)).run();
    expect(order()).toEqual(["a", "b", "c"]);
  });

  it("adds a testimonial hidden, for her to confirm, with no automatic undo", async () => {
    const c = await check({ kind: "testimonial", quote: "“Magic.”", name: "Ada", role: "Glow Co." });
    expect(c.proposal.label).toMatch(/hidden/);
    expect(await c.run()).toBeNull();
    expect(store.testimonials[0]).toMatchObject({ quote: "Magic.", name: "Ada", visible: false });
  });

  it("rejects anything outside the safe list, and unknown items", async () => {
    await expect(check({ kind: "delete", what: "everything" })).rejects.toThrow();
    await expect(check({ kind: "words", field: "adminPassword", value: "x" })).rejects.toThrow();
    await expect(check({ kind: "work", work: "nope", field: "title", value: "X" })).rejects.toThrow(/find/);
  });
});
