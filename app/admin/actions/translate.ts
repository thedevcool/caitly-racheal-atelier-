"use server";

import { requireAdmin } from "@/lib/admin";
import { toKorean, type Translated } from "@/lib/translate";

/** Translate one short English line to Korean for the admin's Korean fields. */
export async function translateToKorean(english: string): Promise<Translated | null> {
  await requireAdmin();
  if (typeof english !== "string" || english.length > 300) return null;
  return toKorean(english);
}
