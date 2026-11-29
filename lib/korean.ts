/**
 * Korean lines on the site are written "Korean · English" (for example
 * "숨을 불어넣다 · to breathe life into"). In the admin, Caitly only writes
 * the English half; the Korean half is translated for her (lib/translate.ts).
 * These helpers split and join such lines. Pure, so they're unit tested.
 */
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
const SEPS = [" · ", " — ", " – ", " - "];

export const hasHangul = (s: string) => HANGUL.test(s);

/** Split a stored line into its Korean and English halves, and the separator between them. */
export function splitPair(value: string): { ko: string; en: string; sep: string } {
  for (const sep of SEPS) {
    const at = value.indexOf(sep);
    if (at > 0) {
      const left = value.slice(0, at).trim();
      const right = value.slice(at + sep.length).trim();
      if (hasHangul(left) && !hasHangul(right)) return { ko: left, en: right, sep };
    }
  }
  return hasHangul(value)
    ? { ko: value.trim(), en: "", sep: " · " }
    : { ko: "", en: value.trim(), sep: " · " };
}

/** Join the halves back into one line (just one half if the other is empty). */
export function joinPair(ko: string, en: string, sep = " · ") {
  const k = ko.trim();
  const e = en.trim();
  return k && e ? `${k}${sep}${e}` : k || e;
}
