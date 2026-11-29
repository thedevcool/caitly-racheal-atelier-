/**
 * English → Korean for the admin's Korean lines (server only).
 *
 * - With GOOGLE_TRANSLATE_API_KEY set: Google Cloud Translation (official API;
 *   the first 500,000 characters a month are free, which this site will never
 *   come near, but Google asks for a billing account to issue the key).
 * - Without it: MyMemory's free public API (no key, no account; a few thousand
 *   characters a day, plenty for editing a handful of short lines).
 *
 * Only short admin text is ever sent (never visitor data), and only when
 * Caitly changes an English line. Returns null when translation isn't
 * possible, and the admin then simply asks her to type the Korean.
 */
const MAX = 300;
const TIMEOUT = 6000;

export type Translated = { text: string; by: "google" | "mymemory" };

export async function toKorean(english: string): Promise<Translated | null> {
  const q = english.trim().slice(0, MAX);
  if (!q || process.env.TRANSLATE_PROVIDER === "off") return null;
  try {
    const key = process.env.GOOGLE_TRANSLATE_API_KEY;
    if (key) {
      const r = await fetch(
        `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ q, source: "en", target: "ko", format: "text" }),
          signal: AbortSignal.timeout(TIMEOUT),
          cache: "no-store",
        },
      );
      if (!r.ok) return null;
      const j = (await r.json()) as { data?: { translations?: { translatedText?: string }[] } };
      const text = j.data?.translations?.[0]?.translatedText?.trim();
      return text ? { text: tidy(text), by: "google" } : null;
    }
    const r = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=en|ko`,
      { signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" },
    );
    if (!r.ok) return null;
    const j = (await r.json()) as { responseStatus?: number; responseData?: { translatedText?: string } };
    const text = j.responseData?.translatedText?.trim();
    // MyMemory answers 200 with a warning text when its daily quota is used up
    if (j.responseStatus !== 200 || !text || /MYMEMORY WARNING|QUOTA/i.test(text)) return null;
    return { text: tidy(text), by: "mymemory" };
  } catch {
    return null; // offline, timed out, or the service is down
  }
}

/** Translators sometimes add a full stop or keep the English quotes: drop them for short lines. */
function tidy(s: string) {
  return s
    .replace(/&#39;/g, "’")
    .replace(/&quot;/g, "")
    .replace(/^["“'‘]+|["”'’]+$/g, "")
    .replace(/[.。]$/, "")
    .trim();
}
