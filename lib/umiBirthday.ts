/**
 * Oméa's birthday: 1 December. Umi always remembers it: the app throws her a
 * little party when she opens it that day, and Umi wishes her well in chat.
 */
export const BIRTHDAY = { month: 12, day: 1 } as const;

/** Is it her birthday (by her phone's own date)? */
export const isBirthday = (d = new Date()) =>
  d.getMonth() + 1 === BIRTHDAY.month && d.getDate() === BIRTHDAY.day;

/** Her date, written out for Umi, e.g. "Monday 1 December 2026" */
export const todayText = (d = new Date()) =>
  d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** What Umi is told about today (her date comes from her phone) */
export function todayNote(today: string | undefined): string {
  // only a plain date is accepted, e.g. "Monday, 1 December 2026"
  const t = typeof today === "string" ? today.trim() : "";
  if (!/^[A-Z][a-z]+day,? \d{1,2} [A-Z][a-z]+ \d{4}$/.test(t)) return "";
  const hers = /\b1 December\b/.test(t);
  return `Today is ${t} (her date).${
    hers
      ? " It's Oméa's birthday today! Wish her a warm, heartfelt happy birthday at the start of your reply (once in a chat, not in every message), then help with what she asked."
      : ""
  }`;
}
