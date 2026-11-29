"use server";

import { publish, requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { startDraft } from "@/lib/draft";
import { check, siteState } from "@/lib/umiApply";
import { ACTION_WORDS, type Proposal, type UmiChange } from "@/lib/umiChanges";
import { headers } from "next/headers";
import {
  describeImage,
  providers,
  rotate,
  type ChatTurn,
  type ImageDetails,
  type ProviderId,
} from "@/lib/umiAi";
import { closestTopic, CONFIDENT, GUESS, learnable, rank } from "@/lib/umiBrain";

export type UmiAnswer = {
  text: string;
  topic: string | null;
  /** who answered: Umi's own memory, or the provider that did */
  by: "umi" | ProviderId;
  /** the memory it came from (or was saved as), so "Not right?" can forget it */
  memoryId?: string;
  /** changes Umi prepared, each checked and ready for Apply */
  proposals?: Proposal[];
  /** changes Umi tried to prepare but that didn't pass the checks, in plain words */
  problems?: string[];
};

const MAX_MEMORIES = 500;

/** Can Umi answer free-form questions (a provider key is set, or it has learned something)? */
export async function umiHasAi(): Promise<boolean> {
  await requireAdmin();
  return providers().length > 0 || (await db.umiMemory.count()) > 0;
}

/**
 * Ask Umi. Order: Umi's own memory (if it's confident) → Gemini → Groq →
 * OpenRouter (silently, first good answer wins, and Umi learns it) → Umi's
 * best guess. Null means "use the written guidebook".
 */
export async function askUmiAction(history: ChatTurn[]): Promise<UmiAnswer | null> {
  await requireAdmin();
  if (!Array.isArray(history) || history.length === 0 || history.length > 40) return null;
  const turns = history
    .filter((t) => t && (t.from === "you" || t.from === "umi") && typeof t.text === "string")
    .map((t) => ({ from: t.from, text: t.text.slice(0, 600) }));
  const last = turns.at(-1);
  if (!last || last.from !== "you") return null;
  const earlier = turns.slice(0, -1).filter((t) => t.from === "you").length;
  // "Do this for me" and "write me…" depend on the site as it is now: no memory, no learning
  const doing = ACTION_WORDS.test(last.text);

  // 1. Umi AI: a close match in what it has learned (standalone questions only)
  const memories = await db.umiMemory.findMany({
    select: { id: true, question: true, answer: true, topic: true },
  });
  const best = earlier === 0 && !doing ? rank(last.text, memories)[0] : undefined;
  if (best && best.score >= CONFIDENT) {
    await db.umiMemory.update({ where: { id: best.memory.id }, data: { hits: { increment: 1 } } });
    const topic = best.memory.topic ?? closestTopic(last.text, best.memory.answer);
    return { text: best.memory.answer, topic, by: "umi", memoryId: best.memory.id };
  }

  // 2. The providers, in turn; Umi learns the answer
  const rotated = await rotate(turns, undefined, doing ? await siteState() : undefined);
  // Every answer gets Show me how / Take me there: if the provider named no topic, Umi picks the closest
  const out = rotated && { ...rotated, topic: rotated.topic ?? closestTopic(last.text, rotated.text) };
  if (out) {
    // check every change Umi prepared, exactly as Apply will
    const proposals: Proposal[] = [];
    const problems: string[] = [];
    for (const raw of out.changes) {
      try {
        proposals.push((await check(raw)).proposal);
      } catch (e) {
        problems.push(e instanceof Error ? e.message : "One change didn’t pass the checks.");
      }
    }
    if (proposals.length || problems.length || doing)
      return { text: out.text, topic: out.topic, by: out.by, proposals, problems };
    let memoryId: string | undefined;
    if (learnable(last.text, earlier)) {
      const saved = await db.umiMemory.create({
        data: { question: last.text, answer: out.text, topic: out.topic, source: out.by },
      });
      memoryId = saved.id;
      await prune();
    }
    return { text: out.text, topic: out.topic, by: out.by, memoryId };
  }

  // 3. Every provider is unavailable: Umi's best guess, if it has one
  if (best && best.score >= GUESS) {
    const topic = best.memory.topic ?? closestTopic(last.text, best.memory.answer);
    return { text: best.memory.answer, topic, by: "umi", memoryId: best.memory.id };
  }
  return null;
}

/** "Not right?": Umi forgets that answer, so the next time it asks the providers afresh. */
export async function forgetUmiAnswer(memoryId: string): Promise<void> {
  await requireAdmin();
  if (typeof memoryId !== "string" || !memoryId) return;
  await db.umiMemory.deleteMany({ where: { id: memoryId } });
}

/** Keep memory small: past the cap, the least-used, oldest answers go first. */
async function prune() {
  const extra = (await db.umiMemory.count()) - MAX_MEMORIES;
  if (extra <= 0) return;
  const old = await db.umiMemory.findMany({
    orderBy: [{ hits: "asc" }, { updatedAt: "asc" }],
    take: extra,
    select: { id: true },
  });
  await db.umiMemory.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

/** Apply one change Umi prepared (checked again first). Returns the change that undoes it. */
export async function applyUmiChange(
  change: UmiChange,
): Promise<{ ok: true; undo: UmiChange | null } | { ok: false; message: string }> {
  await requireAdmin();
  try {
    const c = await check(change);
    const undo = await c.run();
    publish();
    return { ok: true, undo };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "That didn’t work. Please try again." };
  }
}

/** See a Words or room text change on the real page before applying it (only she sees it). */
export async function previewUmiChange(change: UmiChange): Promise<string | null> {
  await requireAdmin();
  const c = (await check(change).catch(() => null))?.proposal.change;
  if (c?.kind === "words") {
    await startDraft({ settings: { [c.field]: c.value } });
    return "/";
  }
  if (c?.kind === "room" && c.field !== "visible") {
    await startDraft({ rooms: { [c.room]: { [c.field]: c.value } } });
    return `/#${c.room}`;
  }
  return null;
}

/**
 * Umi looks at an uploaded picture (or a video's poster) and suggests alt text,
 * a title, a category and, for reels, a hook. Null when no AI can see images.
 */
export async function describeUpload(
  mediaId: string,
  hint: { room?: string; video?: boolean } = {},
): Promise<ImageDetails | null> {
  await requireAdmin();
  if (!providers().some((p) => p.id !== "groq")) return null;
  const media = await db.media.findUnique({ where: { id: mediaId } });
  if (!media || media.kind !== "IMAGE") return null;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const src = media.url.startsWith("http") ? media.url : `${origin}${media.url}`;
  // Big photos go through the site's own image resizer first (smaller, faster, within the AI's limits)
  const small = `${origin}/_next/image?url=${encodeURIComponent(src)}&w=1080&q=70`;
  const dataUrl = (await fetchImage(media.bytes > 3_500_000 ? small : src)) ?? (await fetchImage(small));
  if (!dataUrl) return null;
  const categories = [
    ...new Set(
      (await db.work.findMany({ select: { category: true } })).map((w) => w.category).filter(Boolean),
    ),
  ] as string[];
  const out = await describeImage(dataUrl, { ...hint, categories });
  return out && { alt: out.alt, title: out.title, category: out.category, hook: out.hook };
}

async function fetchImage(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      headers: { accept: "image/jpeg,image/*" },
    });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4_000_000) return null;
    return `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}
