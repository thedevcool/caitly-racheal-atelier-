"use server";

import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { providers, rotate, type ChatTurn, type ProviderId } from "@/lib/umiAi";
import { closestTopic, CONFIDENT, GUESS, learnable, rank } from "@/lib/umiBrain";

export type UmiAnswer = {
  text: string;
  topic: string | null;
  /** who answered: Umi's own memory, or the provider that did */
  by: "umi" | ProviderId;
  /** the memory it came from (or was saved as), so "Not right?" can forget it */
  memoryId?: string;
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

  // 1. Umi AI: a close match in what it has learned (standalone questions only)
  const memories = await db.umiMemory.findMany({
    select: { id: true, question: true, answer: true, topic: true },
  });
  const best = earlier === 0 ? rank(last.text, memories)[0] : undefined;
  if (best && best.score >= CONFIDENT) {
    await db.umiMemory.update({ where: { id: best.memory.id }, data: { hits: { increment: 1 } } });
    const topic = best.memory.topic ?? closestTopic(last.text, best.memory.answer);
    return { text: best.memory.answer, topic, by: "umi", memoryId: best.memory.id };
  }

  // 2. The providers, in turn; Umi learns the answer
  const rotated = await rotate(turns);
  // Every answer gets Show me how / Take me there: if the provider named no topic, Umi picks the closest
  const out = rotated && { ...rotated, topic: rotated.topic ?? closestTopic(last.text, rotated.text) };
  if (out) {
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
