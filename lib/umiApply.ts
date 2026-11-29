import "server-only";
import { db } from "./db";
import { balancedStars, slugify } from "./formdata";
import {
  Change,
  ROOM_TEXT,
  SETTING,
  WORDS,
  WORK_TEXT,
  type Proposal,
  type RoomTextField,
  type UmiChange,
  type WordsField,
  type WorkTextField,
} from "./umiChanges";

/**
 * Checking and applying Umi's proposed changes (see lib/umiChanges.ts), with
 * the same rules as the admin forms, and an undo for each.
 */

const URL_RE = /^https?:\/\/[^\s]+\.[^\s]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const short = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const show = (v: unknown) =>
  typeof v === "boolean"
    ? v
      ? "On"
      : "Off"
    : Array.isArray(v)
      ? v.join(", ")
      : short(String(v ?? "")) || "(empty)";

function text(v: unknown, label: string, max: number, stars: boolean, required: boolean): string {
  if (typeof v !== "string") throw new Error(`${label} needs to be text.`);
  const s = v.trim();
  if (required && !s) throw new Error(`${label} can’t be empty.`);
  if (s.length > max) throw new Error(`${label} can be up to ${max} characters.`);
  if (stars && !balancedStars(s)) throw new Error("Each *italic* word needs a star on both sides.");
  return s;
}
function flag(v: unknown, label: string): boolean {
  if (typeof v !== "boolean") throw new Error(`${label} is on or off.`);
  return v;
}
function list(v: unknown, label: string, maxItems: number, maxEach: number): string[] {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\n|,/) : null;
  if (!arr) throw new Error(`${label} needs to be a list.`);
  const out = arr.map((x) => String(x).trim()).filter(Boolean);
  if (out.length > maxItems) throw new Error(`${label}: ${maxItems} at most.`);
  if (out.some((x) => x.length > maxEach))
    throw new Error(`${label}: each can be up to ${maxEach} characters.`);
  return out;
}

/** A video's poster (a picture); none for a photo */
async function posterFor(kind: "IMAGE" | "VIDEO", id: string | null | undefined) {
  if (kind !== "VIDEO" || !id) return null;
  const p = await db.media.findUnique({ where: { id } });
  return p?.kind === "IMAGE" ? p : null;
}

async function uniqueSlug(title: string) {
  const base = slugify(title) || "piece";
  let slug = base;
  for (let n = 2; await db.work.findFirst({ where: { slug } }); n++) slug = `${base}-${n}`;
  return slug;
}

/** The site as it is now, compactly, so the AI can refer to things by id. */
export async function siteState() {
  const [s, rooms, packages, works, testimonials] = await Promise.all([
    db.siteSettings.findUnique({ where: { id: 1 } }),
    db.room.findMany({ orderBy: { order: "asc" } }),
    db.package.findMany({ orderBy: { order: "asc" }, include: { room: { select: { slug: true } } } }),
    db.work.findMany({
      orderBy: [{ room: { order: "asc" } }, { order: "asc" }],
      include: { room: { select: { slug: true } } },
    }),
    db.testimonial.count(),
  ]);
  const words = Object.fromEntries(
    Object.keys(WORDS).map((k) => [k, (s as Record<string, unknown> | null)?.[k] ?? ""]),
  );
  return {
    words,
    rooms: rooms.map((r) => ({
      slug: r.slug,
      visible: r.visible,
      ...Object.fromEntries(Object.keys(ROOM_TEXT).map((k) => [k, (r as Record<string, unknown>)[k] ?? ""])),
      chips: r.chips,
    })),
    packages: packages.map((p) => ({
      id: p.id,
      room: p.room.slug,
      name: p.name,
      priceFrom: p.priceFrom,
      items: p.items,
      visible: p.visible,
      featured: p.featured,
    })),
    works: works.map((w) => ({
      id: w.id,
      room: w.room.slug,
      title: w.title,
      category: w.category ?? "",
      hook: w.hook ?? "",
      sample: w.isPlaceholder,
      visible: w.visible,
      featured: w.featured,
      hasDescription: !!w.description,
    })),
    settings: {
      seoTitle: s?.seoTitle ?? "",
      seoDescription: s?.seoDescription ?? "",
      instagram: s?.instagram ?? "",
      tiktok: s?.tiktok ?? "",
      etsy: s?.etsy ?? "",
      notifyEmail: s?.notifyEmail ? "(set)" : "(empty: her Gmail)",
      confirmVisitor: s?.confirmVisitor ?? false,
      cursorEnabled: s?.cursorEnabled ?? true,
      defaultTheme: s?.defaultTheme ?? "dark",
    },
    testimonials,
  };
}

type Checked = {
  proposal: Proposal;
  /** writes the change; returns the change that undoes it (null: undo by hand) */
  run: () => Promise<UmiChange | null>;
};

/** Validate one change against the site as it is now, and describe it. Throws a friendly message. */
export async function check(raw: unknown): Promise<Checked> {
  const c = await checkOne(raw);
  const view = await viewFor(c.proposal.change);
  return view ? { ...c, proposal: { ...c.proposal, view } } : c;
}

const WORDS_VIEW: Partial<Record<string, string>> = {
  statement: "/#statement",
  contactKorean: "/#commission",
  contactHeadline: "/#commission",
  contactIntro: "/#commission",
  contactButton: "/#commission",
  footerTagline: "/#footer",
  footerNote: "/#footer",
};

/** Where on the public site a change shows (null: nowhere a visitor sees it) */
async function viewFor(c: UmiChange): Promise<string | null> {
  const roomOfWork = async (id: string) =>
    (await db.work.findUnique({ where: { id }, include: { room: { select: { slug: true } } } }))?.room?.slug;
  switch (c.kind) {
    case "words":
      return WORDS_VIEW[c.field] ?? "/";
    case "room":
      return c.field === "visible" ? "/" : `/#${c.room}`;
    case "package":
      return "/#packages";
    case "work":
    case "moveWork": {
      const slug = await roomOfWork(c.work);
      return slug ? `/work/${slug}` : null;
    }
    case "newWork":
      return `/work/${c.room}`;
    case "image": {
      if (c.use === "hero") return "/";
      if (c.use === "contact") return "/#commission";
      if (c.use.startsWith("work:")) {
        const slug = await roomOfWork(c.use.slice(5));
        return slug ? `/work/${slug}` : null;
      }
      return null;
    }
    case "setting":
      return ["instagram", "tiktok", "etsy"].includes(c.field) ? "/#footer" : null;
    default:
      return null;
  }
}

async function checkOne(raw: unknown): Promise<Checked> {
  const parsed = Change.safeParse(raw);
  if (!parsed.success) throw new Error("I couldn’t make sense of that change.");
  const c = parsed.data;

  if (c.kind === "words") {
    const [label, max, stars, required] = WORDS[c.field as WordsField];
    const value = text(c.value, label, max, stars, required);
    const s = await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } });
    const before = String((s as Record<string, unknown>)[c.field] ?? "");
    return {
      proposal: {
        change: { ...c, value },
        label,
        before: show(before),
        after: show(value),
        preview: true,
        href: "/admin/content",
        input: c.field,
      },
      run: async () => {
        await db.siteSettings.update({
          where: { id: 1 },
          data: { [c.field]: value || (required ? value : null) },
        });
        return { kind: "words", field: c.field, value: before };
      },
    };
  }

  if (c.kind === "room") {
    const r = await db.room.findUnique({ where: { slug: c.room } });
    if (!r) throw new Error("I couldn’t find that room.");
    let value: string | string[] | boolean;
    let label: string;
    if (c.field === "chips") {
      label = "Chips";
      value = list(c.value, "Chips", 10, 30);
    } else if (c.field === "visible") {
      label = "Show this room on the site";
      value = flag(c.value, label);
      if (!value && (await db.room.count({ where: { visible: true, NOT: { id: r.id } } })) === 0)
        throw new Error("At least one room has to stay on the site.");
    } else {
      const [l, max, stars, required] = ROOM_TEXT[c.field as RoomTextField];
      label = l;
      value = text(c.value, l, max, stars, required);
    }
    const before = (r as Record<string, unknown>)[c.field] as string | string[] | boolean;
    return {
      proposal: {
        change: { ...c, value },
        label: `${r.name}: ${label}`,
        before: show(before),
        after: show(value),
        preview: c.field !== "visible",
        href: `/admin/rooms/${r.id}`,
        input: c.field === "visible" ? undefined : c.field,
      },
      run: async () => {
        await db.room.update({ where: { id: r.id }, data: { [c.field]: value } });
        return { kind: "room", room: r.slug, field: c.field, value: before ?? "" };
      },
    };
  }

  if (c.kind === "package") {
    const p = await db.package.findUnique({ where: { id: c.pkg } });
    if (!p) throw new Error("I couldn’t find that package.");
    let value: string | string[] | boolean;
    let label: string;
    if (c.field === "items") {
      label = "What’s included";
      value = list(c.value, label, 12, 120);
    } else if (c.field === "visible" || c.field === "featured") {
      label = c.field === "visible" ? "Published" : "Show on the home page";
      value = flag(c.value, label);
      if (c.field === "visible" && value && p.priceFrom.includes("[your price]"))
        throw new Error("It needs a real price before it can be published.");
    } else {
      label = c.field === "name" ? "Name" : "Price";
      value = text(c.value, label, c.field === "name" ? 80 : 60, false, true);
      if (c.field === "priceFrom" && (value as string).includes("[your price]"))
        throw new Error("Please give a real price.");
    }
    const before = (p as Record<string, unknown>)[c.field] as string | string[] | boolean;
    return {
      proposal: {
        change: { ...c, value },
        label: `${p.name}: ${label}`,
        before: show(before),
        after: show(value),
        href: "/admin/packages",
      },
      run: async () => {
        await db.package.update({ where: { id: p.id }, data: { [c.field]: value } });
        return { kind: "package", pkg: p.id, field: c.field, value: before };
      },
    };
  }

  if (c.kind === "work" || c.kind === "moveWork") {
    const w = await db.work.findUnique({ where: { id: c.work } });
    if (!w) throw new Error("I couldn’t find that piece.");
    if (c.kind === "moveWork") {
      const siblings = await db.work.findMany({ where: { roomId: w.roomId }, orderBy: { order: "asc" } });
      const ids = siblings.map((x) => x.id).filter((id) => id !== w.id);
      const was = siblings.findIndex((x) => x.id === w.id);
      const at = c.to === "first" ? 0 : c.to === "last" ? ids.length : Math.min(c.to, ids.length);
      const next = [...ids.slice(0, at), w.id, ...ids.slice(at)];
      return {
        proposal: {
          change: c,
          label: `${w.title}: position`,
          before: `${was + 1} of ${siblings.length}`,
          after:
            at === 0
              ? "First in its room"
              : at === ids.length
                ? "Last in its room"
                : `${at + 1} of ${siblings.length}`,
          href: "/admin/work",
        },
        run: async () => {
          await db.$transaction(next.map((id, order) => db.work.update({ where: { id }, data: { order } })));
          return { kind: "moveWork", work: w.id, to: was }; // undo: back where it was
        },
      };
    }
    let value: string | boolean;
    let label: string;
    if (c.field === "visible" || c.field === "featured" || c.field === "showCaseStudy") {
      label = {
        visible: "Show on the site",
        featured: "Show on the home page",
        showCaseStudy: "Case-study page",
      }[c.field];
      value = flag(c.value, label);
    } else {
      const [l, max, required] = WORK_TEXT[c.field as WorkTextField];
      label = l;
      value = text(c.value, l, max, false, required);
      if (c.field === "externalUrl" && value && !URL_RE.test(value))
        throw new Error("Links need to start with https://");
    }
    const before = (w as Record<string, unknown>)[c.field] as string | boolean | null;
    return {
      proposal: {
        change: { ...c, value },
        label: `${w.title}: ${label}`,
        before: show(before),
        after: show(value),
        href: `/admin/work/${w.id}`,
        input: typeof value === "string" ? c.field : undefined,
      },
      run: async () => {
        const data = typeof value === "string" && c.field !== "title" ? value || null : value;
        await db.work.update({ where: { id: w.id }, data: { [c.field]: data } });
        return { kind: "work", work: w.id, field: c.field, value: before ?? "" };
      },
    };
  }

  if (c.kind === "setting") {
    const label = SETTING[c.field];
    let value: string | boolean;
    if (c.field === "confirmVisitor" || c.field === "cursorEnabled") value = flag(c.value, label);
    else if (c.field === "defaultTheme") {
      if (c.value !== "dark" && c.value !== "light" && c.value !== "system")
        throw new Error("The look can be dark, light or match the visitor’s phone.");
      value = c.value;
    } else {
      const max = c.field === "seoTitle" ? 70 : c.field === "seoDescription" ? 170 : 300;
      value = text(c.value, label, max, false, c.field === "seoTitle" || c.field === "seoDescription");
      if (["instagram", "tiktok", "etsy"].includes(c.field) && value && !URL_RE.test(value))
        throw new Error("Links need to start with https://");
      if (c.field === "notifyEmail" && value && !EMAIL_RE.test(value))
        throw new Error("That email doesn’t look right.");
    }
    const s = await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } });
    const before = (s as Record<string, unknown>)[c.field] as string | boolean | null;
    return {
      proposal: {
        change: { ...c, value },
        label,
        before: c.field === "notifyEmail" ? (before ? "Your chosen address" : "Your Gmail") : show(before),
        after: show(value),
        href: "/admin/settings",
        input: typeof value === "string" ? c.field : undefined,
      },
      run: async () => {
        const data =
          typeof value === "string" && ["instagram", "tiktok", "etsy", "notifyEmail"].includes(c.field)
            ? value || null
            : value;
        await db.siteSettings.update({ where: { id: 1 }, data: { [c.field]: data } });
        return { kind: "setting", field: c.field, value: before ?? "" };
      },
    };
  }

  if (c.kind === "newWork") {
    const room = await db.room.findUnique({ where: { slug: c.room } });
    if (!room) throw new Error("I couldn’t find that room.");
    const media = await db.media.findUnique({ where: { id: c.media } });
    if (!media) throw new Error("I couldn’t find that file. Please share it with me again.");
    const poster = await posterFor(media.kind, c.poster);
    const title = text(c.title, "Title", WORK_TEXT.title[1], false, true);
    const opt = (v: unknown, field: WorkTextField) => {
      const [label, max] = WORK_TEXT[field];
      return v ? text(v, label, max, false, false) || null : null;
    };
    const category = opt(c.category, "category");
    const hook = media.kind === "VIDEO" ? opt(c.hook, "hook") : null;
    const description = opt(c.description, "description");
    const externalUrl = opt(c.externalUrl, "externalUrl");
    if (externalUrl && !URL_RE.test(externalUrl)) throw new Error("Links need to start with https://");
    const featured = c.featured === true;
    const shown = poster ?? (media.kind === "IMAGE" ? media : null);
    return {
      proposal: {
        change: {
          ...c,
          title,
          category,
          hook,
          description,
          externalUrl,
          featured,
          poster: poster?.id ?? null,
        },
        label: `New piece in ${room.name}${featured ? " (on the home page)" : ""}`,
        before: "(none)",
        after: [title, category, hook && `“${hook}”`].filter(Boolean).join(" · "),
        href: "/admin/work",
        ...(shown ? { image: { src: shown.url } } : {}),
      },
      run: async () => {
        const last = await db.work.findFirst({ where: { roomId: room.id }, orderBy: { order: "desc" } });
        const w = await db.work.create({
          data: {
            roomId: room.id,
            title,
            slug: await uniqueSlug(title),
            category,
            hook,
            description,
            externalUrl,
            featured,
            mediaType: media.kind,
            mediaId: media.id,
            posterId: poster?.id ?? null,
            order: (last?.order ?? -1) + 1,
            visible: true,
            isPlaceholder: false,
            meta: { addedByUmi: true },
          },
        });
        // so the picture is described for people who can't see it
        if (!media.alt) await db.media.update({ where: { id: media.id }, data: { alt: title } });
        return { kind: "unaddWork", work: w.id };
      },
    };
  }

  if (c.kind === "unaddWork") {
    const w = await db.work.findUnique({ where: { id: c.work } });
    const meta = (w?.meta ?? {}) as { addedByUmi?: unknown };
    if (!w || meta.addedByUmi !== true) throw new Error("I can only undo pieces I added.");
    return {
      proposal: {
        change: c,
        label: `Remove “${w.title}”`,
        before: w.title,
        after: "(removed)",
        href: "/admin/work",
      },
      run: async () => {
        await db.work.delete({ where: { id: w.id } });
        return null;
      },
    };
  }

  if (c.kind === "image") {
    const media = await db.media.findUnique({ where: { id: c.media } });
    const urlOf = async (id: string | null | undefined) =>
      id ? ((await db.media.findUnique({ where: { id } }))?.url ?? undefined) : undefined;
    if (c.use.startsWith("work:")) {
      if (!media) throw new Error("I couldn’t find that file.");
      const w = await db.work.findUnique({ where: { id: c.use.slice(5) } });
      if (!w) throw new Error("I couldn’t find that piece.");
      const poster = await posterFor(media.kind, c.poster);
      return {
        proposal: {
          change: { ...c, poster: poster?.id ?? null },
          label: `${w.title}: ${media.kind === "VIDEO" ? "video" : "picture"}`,
          before: "What it shows now",
          after: media.alt || (media.kind === "VIDEO" ? "A new video" : "A new picture"),
          href: `/admin/work/${w.id}`,
          ...(poster || media.kind === "IMAGE"
            ? { image: { src: (poster ?? media).url, was: await urlOf(w.posterId ?? w.mediaId) } }
            : {}),
        },
        run: async () => {
          await db.work.update({
            where: { id: w.id },
            data: {
              mediaId: media.id,
              mediaType: media.kind,
              posterId: poster?.id ?? null,
              isPlaceholder: false,
            },
          });
          return { kind: "image", use: c.use, media: w.mediaId, poster: w.posterId };
        },
      };
    }
    if (!media || media.kind !== "IMAGE") throw new Error("I couldn’t find that picture.");
    const field = { hero: "heroImageId", contact: "contactImageId", share: "ogImageId" }[
      c.use as "hero" | "contact" | "share"
    ];
    const label = {
      hero: "Hero picture",
      contact: "Commission picture",
      share: "Picture when your site is shared",
    }[c.use as "hero" | "contact" | "share"];
    const s = await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } });
    const prev = (s as Record<string, unknown>)[field] as string | null;
    return {
      proposal: {
        change: c,
        label,
        before: prev ? "The current picture" : "(none)",
        after: media.alt || "A new picture",
        href: c.use === "share" ? "/admin/settings" : "/admin/content",
        image: { src: media.url, was: await urlOf(prev) },
      },
      run: async () => {
        await db.siteSettings.update({ where: { id: 1 }, data: { [field]: media.id } });
        return prev ? { kind: "image", use: c.use, media: prev } : null;
      },
    };
  }

  // testimonial: added hidden, so she confirms it's real (and has permission) before it shows
  const quote = text(c.quote.replace(/^["“]+|["”]+$/g, ""), "Their words", 600, false, true);
  const name = text(c.name, "Their name", 80, false, true);
  const role = c.role ? text(c.role, "Their role", 80, false, false) : "";
  return {
    proposal: {
      change: { kind: "testimonial", quote, name, role },
      label: "New testimonial (hidden until you confirm it)",
      before: "(none)",
      after: `“${short(quote, 120)}” — ${name}${role ? `, ${role}` : ""}`,
      href: "/admin/testimonials",
    },
    run: async () => {
      const last = await db.testimonial.findFirst({ orderBy: { order: "desc" } });
      await db.testimonial.create({
        data: { quote, name, role: role || null, visible: false, order: (last?.order ?? -1) + 1 },
      });
      return null; // a new testimonial is removed by hand in Testimonials (Umi never deletes)
    },
  };
}
