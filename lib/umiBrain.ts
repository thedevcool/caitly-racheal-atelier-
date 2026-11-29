/**
 * Umi AI: Umi's own small "model". It doesn't call anyone: it remembers every
 * answer the AI providers gave (the UmiMemory table) and, for a new question,
 * finds the most similar question it has already learned (TF-IDF cosine
 * similarity over words, with light stemming and synonyms). A close match is
 * answered by Umi itself; anything else goes to the providers, whose answer it
 * then learns. Pure functions, so they're unit tested.
 */
import { GUIDE } from "./guide";

export type Memory = { id: string; question: string; answer: string; topic: string | null };

/** A close match: the same question, asked another way. */
export const CONFIDENT = 0.72;
/** When every AI is unavailable, Umi's own model answers from a learned answer above this. */
export const GUESS = 0.45;

const STOP = new Set(
  "a an the i me my mine we our you your it its is are am be was were do does did can could would should will how what where when why which who to of in on at for with and or but if so this that these those there here please just about from into by as up out then than".split(
    " ",
  ),
);
const SAME: Record<string, string> = {
  photo: "picture",
  image: "picture",
  pic: "picture",
  pictur: "picture",
  clip: "video",
  reel: "video",
  ugc: "video",
  cost: "price",
  pric: "price",
  rate: "price",
  packag: "price",
  modify: "change",
  edit: "change",
  updat: "change",
  alter: "change",
  remov: "delete",
  erase: "delete",
  brief: "enquiry",
  enquiri: "enquiry",
  inquiry: "enquiry",
  inquiri: "enquiry",
  messag: "enquiry",
  review: "testimonial",
  quot: "testimonial",
  web: "site",
  websit: "site",
  homepag: "home",
};

function stem(w: string) {
  for (const end of ["ing", "ies", "ed", "es", "s", "e"])
    if (w.length > end.length + 2 && w.endsWith(end)) return w.slice(0, -end.length);
  return w;
}

/** Meaningful words of a question, normalised (so "photos" and "picture" meet). */
export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => {
      const s = stem(w);
      const same = SAME[s] ?? SAME[w];
      return same ? stem(same) : s; // synonyms meet in the same stemmed form
    });
}

/** Similarity (0–1) of a question to each remembered question; best first. */
export function rank<T extends Memory>(question: string, memories: T[]): { memory: T; score: number }[] {
  const q = tokens(question);
  if (q.length < 2 || memories.length === 0) return [];
  const docs = memories.map((m) => tokens(m.question));
  const df = new Map<string, number>();
  for (const d of [...docs, q]) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = docs.length + 1;
  const vec = (d: string[]) => {
    const v = new Map<string, number>();
    for (const w of d) v.set(w, (v.get(w) ?? 0) + 1);
    for (const [w, tf] of v) v.set(w, tf * (1 + Math.log(n / (df.get(w) ?? 1))));
    return v;
  };
  const norm = (v: Map<string, number>) => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
  const qv = vec(q);
  const qn = norm(qv);
  return docs
    .map((d, i) => {
      const dv = vec(d);
      let dot = 0;
      for (const [w, x] of qv) dot += x * (dv.get(w) ?? 0);
      return { memory: memories[i], score: dot / (qn * norm(dv)) };
    })
    .sort((a, b) => b.score - a.score);
}

/** Worth remembering? Only clear, standalone questions (not "and then?" follow-ups). */
export function learnable(question: string, turnsBefore: number) {
  return tokens(question).length >= 2 && turnsBefore === 0;
}

/** Below this, nothing in the guidebook is related enough to link to. */
export const RELATED = 0.2;

/**
 * The guidebook topic closest to a question (or, failing that, to the answer
 * given), so every answer can offer "Show me how" and "Take me there".
 */
export function closestTopic(question: string, answer = ""): string | null {
  const pages = GUIDE.map((g) => ({
    id: g.id,
    question: `${g.q} ${g.keys.map((k) => k.replace(/^~/, "")).join(" ")}`,
    answer: "",
    topic: g.id,
  }));
  for (const text of [question, `${question} ${answer}`]) {
    const [top] = rank(text, pages);
    if (top && top.score >= RELATED) return top.memory.id;
  }
  return null;
}
