"use server";

import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

/** Chat history for the Umi app (/chat): Caitly's conversations, newest first. */

export type SavedMessage = { from: "you" | "umi"; text: string; data?: Prisma.InputJsonValue | null };
export type ChatSummary = { id: string; title: string; updatedAt: string };

export async function listUmiChats(): Promise<ChatSummary[]> {
  await requireAdmin();
  const chats = await db.umiChat.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: { id: true, title: true, updatedAt: true },
  });
  return chats.map((c) => ({ ...c, updatedAt: c.updatedAt.toISOString() }));
}

export async function getUmiChat(id: string) {
  await requireAdmin();
  if (typeof id !== "string") return null;
  const chat = await db.umiChat.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 500 } },
  });
  if (!chat) return null;
  return {
    id: chat.id,
    title: chat.title,
    messages: chat.messages.map((m) => ({
      from: m.from === "you" ? ("you" as const) : ("umi" as const),
      text: m.text,
      data: m.data,
    })),
  };
}

/** A short title from her first message */
const titleFrom = (text: string) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || "New chat";
};

/**
 * Add messages to a chat (starting a new one when `chatId` is null, titled by
 * her first message). Returns the chat's id.
 */
export async function saveUmiMessages(
  chatId: string | null,
  messages: SavedMessage[],
): Promise<string | null> {
  await requireAdmin();
  const clean = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.from === "you" || m.from === "umi") && typeof m.text === "string")
    .slice(0, 50)
    .map((m) => ({
      from: m.from,
      text: m.text.slice(0, 20000),
      data: m.data === null || m.data === undefined ? undefined : m.data,
    }));
  if (!clean.length) return chatId;
  let id = typeof chatId === "string" && chatId ? chatId : null;
  if (id && !(await db.umiChat.findUnique({ where: { id }, select: { id: true } }))) id = null;
  if (!id) {
    const first = clean.find((m) => m.from === "you" && m.text.trim());
    if (!first) return null; // a chat starts when she says something
    id = (await db.umiChat.create({ data: { title: titleFrom(first.text) } })).id;
  }
  // createMany keeps one timestamp; space them a millisecond apart so order survives
  const now = Date.now();
  await db.$transaction([
    ...clean.map((m, i) =>
      db.umiMessage.create({ data: { chatId: id!, ...m, createdAt: new Date(now + i) } }),
    ),
    db.umiChat.update({ where: { id }, data: { updatedAt: new Date(now + clean.length) } }),
  ]);
  return id;
}

export async function renameUmiChat(id: string, title: string) {
  await requireAdmin();
  const t = String(title ?? "")
    .trim()
    .slice(0, 80);
  if (!t) return;
  await db.umiChat.updateMany({ where: { id }, data: { title: t } });
}

/** She can delete her own conversations (and their messages) from the history. */
export async function deleteUmiChat(id: string) {
  await requireAdmin();
  await db.umiChat.deleteMany({ where: { id } });
}
