/**
 * What Umi may change on Caitly's behalf: a short, safe list. Umi only ever
 * proposes; nothing is saved until she taps Apply, and every change can be
 * undone. Nothing here can delete (except Undo removing a piece Umi just
 * added), or touch passwords or keys.
 * (Types and limits only, so the chat can share them; the server applies them
 * in lib/umiApply.ts with the same rules as the admin forms.)
 */
import { z } from "zod";

/** Words (SiteSettings text): field → [label, max length, gold-italic stars allowed, required] */
export const WORDS = {
  heroKorean: ["Hero Korean line", 120, false, true],
  heroHeadline: ["Hero headline", 120, true, true],
  heroIntro: ["Hero intro", 400, false, true],
  heroCtaPrimary: ["First hero button", 40, false, true],
  heroCtaSecondary: ["Second hero button", 40, false, true],
  statement: ["Statement", 300, true, true],
  contactKorean: ["Commission Korean line", 120, false, true],
  contactHeadline: ["Commission headline", 120, true, true],
  contactIntro: ["Commission intro", 400, false, true],
  contactButton: ["Commission button", 40, false, true],
  footerTagline: ["Footer tagline", 120, false, true],
  footerNote: ["Footer small print", 300, false, false],
  assembleWorking: ["Building caption", 90, false, true],
  assembleDone: ["Finished caption", 90, false, true],
} as const;
export type WordsField = keyof typeof WORDS;

export const ROOM_TEXT = {
  name: ["Room name", 60, false, true],
  korean: ["Korean name", 30, false, true],
  navLabel: ["Menu label", 30, false, true],
  service: ["Form option", 60, false, true],
  headline: ["Headline", 120, true, true],
  body: ["Description", 600, false, true],
  ctaLabel: ["Button", 40, false, true],
  galleryTitle: ["Gallery title", 80, false, false],
  galleryCaption: ["Gallery caption", 120, false, false],
} as const;
export type RoomTextField = keyof typeof ROOM_TEXT;

export const WORK_TEXT = {
  title: ["Title", 100, true],
  category: ["Category", 40, false],
  hook: ["Hook", 160, false],
  description: ["Description", 2000, false],
  externalUrl: ["Link", 300, false],
} as const;
export type WorkTextField = keyof typeof WORK_TEXT;

export const SETTING = {
  seoTitle: "Google title",
  seoDescription: "Google description",
  instagram: "Instagram link",
  tiktok: "TikTok link",
  etsy: "Etsy link",
  notifyEmail: "Where enquiry emails go",
  confirmVisitor: "Thank-you emails to clients",
  cursorEnabled: "Custom cursor",
  defaultTheme: "First-visit look",
} as const;
export type SettingField = keyof typeof SETTING;

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

/** The shapes the AI may return (checked again, fully, before anything is saved). */
export const Change = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("words"), field: z.enum(keys(WORDS)), value: z.string() }),
  z.object({
    kind: z.literal("room"),
    room: z.string(),
    field: z.enum([...keys(ROOM_TEXT), "chips", "visible"] as [string, ...string[]]),
    value: z.union([z.string(), z.array(z.string()), z.boolean()]),
  }),
  z.object({
    kind: z.literal("package"),
    pkg: z.string(),
    field: z.enum(["name", "priceFrom", "items", "visible", "featured"]),
    value: z.union([z.string(), z.array(z.string()), z.boolean()]),
  }),
  z.object({
    kind: z.literal("work"),
    work: z.string(),
    field: z.enum([...keys(WORK_TEXT), "visible", "featured", "showCaseStudy"] as [string, ...string[]]),
    value: z.union([z.string(), z.boolean()]),
  }),
  z.object({
    kind: z.literal("moveWork"),
    work: z.string(),
    /** "first", "last", or a position (0 = first) */
    to: z.union([z.enum(["first", "last"]), z.number().int().min(0).max(500)]),
  }),
  z.object({
    kind: z.literal("setting"),
    field: z.enum(keys(SETTING)),
    value: z.union([z.string(), z.boolean()]),
  }),
  z.object({
    kind: z.literal("image"),
    /** where it goes: the hero, the commission section, the sharing picture, or a piece */
    use: z.string().regex(/^(hero|contact|share|work:[\w-]+)$/),
    media: z.string(),
    /** a video piece's poster, restored by Undo */
    poster: z.string().nullable().optional(),
  }),
  z.object({
    /** a new piece of work in a room, from a file she shared (or a picture Umi painted) */
    kind: z.literal("newWork"),
    room: z.string(),
    media: z.string(),
    poster: z.string().nullable().optional(),
    title: z.string(),
    category: z.string().nullable().optional(),
    hook: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    externalUrl: z.string().nullable().optional(),
    featured: z.boolean().optional(),
  }),
  z.object({
    /** Undo for newWork only: removes a piece Umi added (never anything else) */
    kind: z.literal("unaddWork"),
    work: z.string(),
  }),
  z.object({
    kind: z.literal("testimonial"),
    quote: z.string(),
    name: z.string(),
    role: z.string().optional(),
  }),
]);
export type UmiChange = z.infer<typeof Change>;

/** A change ready to show: what it is, before → after, and where to see it. */
export type Proposal = {
  change: UmiChange;
  label: string;
  before: string;
  after: string;
  /** a public page to preview it on (text changes to Words and rooms) */
  preview?: boolean;
  /** the admin page it lives on */
  href: string;
  /** the form field it fills on that page, kept in step after Apply */
  input?: string;
  /** a new picture to look at before applying (and the one it replaces) */
  image?: { src: string; was?: string };
  /** the public page (and section) where it shows, for the snap in the chat */
  view?: string;
  /** Umi already applied it (she asked it to); `undo` takes it back */
  done?: boolean;
  undo?: UmiChange | null;
  /** where the card is now, kept in her chat history */
  state?: "ready" | "done" | "undone" | "dismissed";
};

/** Which part of the site a change touches: two changes with the same target are alternatives */
export function targetOf(c: UmiChange): string {
  switch (c.kind) {
    case "words":
    case "setting":
      return `${c.kind}:${c.field}`;
    case "room":
      return `room:${c.room}:${c.field}`;
    case "package":
      return `package:${c.pkg}:${c.field}`;
    case "work":
      return `work:${c.work}:${c.field}`;
    case "moveWork":
      return `move:${c.work}`;
    case "image":
      return `image:${c.use}`;
    case "newWork":
      return `new:${c.media}`;
    case "unaddWork":
      return `unadd:${c.work}`;
    case "testimonial":
      return `testimonial:${c.quote}`;
  }
}

/** Requests to do or write something skip Umi's memory: they depend on the site as it is now. */
export const ACTION_WORDS =
  /\b(change|set|make|hide|unhide|show|publish|unpublish|turn|move|put|rename|write|rewrite|draft|add|update|edit|replace|shorten|lengthen|improve|fix|create|switch|swap|suggest|give me|ideas?|generate|paint|draw|design|picture|image|photo|tweak|twerk|undo|revert|redo|shorter|longer|instead|again|back)\b/i;
