"use server";

import { requireAdmin } from "@/lib/admin";
import { askUmi, aiConfig, type ChatTurn, type UmiReply } from "@/lib/umiAi";

/** Is Umi's AI switched on (an AI_API_KEY is set)? */
export async function umiHasAi(): Promise<boolean> {
  await requireAdmin();
  return !!aiConfig();
}

/** Ask Umi a free-form question. Null means "use the guidebook instead". */
export async function askUmiAction(history: ChatTurn[]): Promise<UmiReply | null> {
  await requireAdmin();
  if (!Array.isArray(history) || history.length === 0 || history.length > 40) return null;
  const clean = history
    .filter((t) => t && (t.from === "you" || t.from === "umi") && typeof t.text === "string")
    .map((t) => ({ from: t.from, text: t.text.slice(0, 600) }));
  return askUmi(clean);
}
