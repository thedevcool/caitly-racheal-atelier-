/**
 * The AI providers behind Umi's guide chat (server only), tried in turn:
 * Google Gemini → Groq → OpenRouter. Each is free and optional: a provider
 * is used only when its key is set, and when one fails (no key, over its
 * free limit, down) the question silently passes to the next. Umi's own
 * memory (lib/umiBrain.ts) sits in front of them and learns their answers.
 *
 * - GEMINI_API_KEY: free from Google AI Studio, no card. GEMINI_MODEL optional.
 * - GROQ_API_KEY: free from GroqCloud, no card. GROQ_MODEL optional.
 * - OPENROUTER_API_KEY: free from OpenRouter; uses its free-models router. OPENROUTER_MODEL optional.
 *
 * All three speak the same OpenAI-style chat API. Only what Caitly types into
 * the chat is ever sent (no visitor data, no enquiries).
 */
import { GUIDE } from "./guide";

export type ChatTurn = { from: "you" | "umi"; text: string };
export type ProviderId = "gemini" | "groq" | "openrouter";
export type UmiReply = { text: string; topic: string | null; changes: unknown[] };
export type Provider = { id: ProviderId; base: string; key: string; model: string };

const ORDER: { id: ProviderId; base: string; keyVar: string; modelVar: string; model: string }[] = [
  {
    id: "gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyVar: "GEMINI_API_KEY",
    modelVar: "GEMINI_MODEL",
    model: "gemini-flash-latest",
  },
  {
    id: "groq",
    base: "https://api.groq.com/openai/v1",
    keyVar: "GROQ_API_KEY",
    modelVar: "GROQ_MODEL",
    model: "openai/gpt-oss-120b",
  },
  {
    id: "openrouter",
    base: "https://openrouter.ai/api/v1",
    keyVar: "OPENROUTER_API_KEY",
    modelVar: "OPENROUTER_MODEL",
    model: "openrouter/free", // OpenRouter picks one of its free models each time
  },
];

/** The providers with a key, in rotation order. */
export function providers(env: Record<string, string | undefined> = process.env): Provider[] {
  return ORDER.flatMap((p) => {
    const key = env[p.keyVar]?.trim();
    return key ? [{ id: p.id, base: p.base, key, model: env[p.modelVar]?.trim() || p.model }] : [];
  });
}

/** The guidebook, compactly, as the providers' knowledge. */
function knowledge() {
  return GUIDE.map((g) => `[${g.id}] ${g.q}\n${g.steps.map((s) => `- ${s}`).join("\n")}`).join("\n\n");
}

const SYSTEM = `You are Umi (우미), the small, warm guide inside the admin of Caitly Racheal Atelier, a creative studio website (UGC and AI video ads, Etsy designs, websites, research support). You help Caitly, the owner, run her site. She is not technical.

How to answer:
- Simple, friendly English. Short: at most 5 sentences, or up to 5 numbered steps. No markdown headings, no code.
- Only describe what the guidebook below says the admin can do. Never invent buttons, pages or features. If something isn't covered, say so kindly and suggest the closest topic, or that her developer can help.
- Admin sections: Dashboard, Enquiries, Work, Words, Rooms, Packages, Testimonials, Settings. Changes go live when she taps Save changes.
- If one guidebook topic fits her question, put its id (the word in [brackets]) as "topic", so she gets "Show me how" and "Take me there" buttons. Otherwise use null.

You can also do things for her. When she asks you to change, set, write, hide, show, publish or move something, prepare it in "changes" (at most 3). She sees each one and taps Apply herself, and can Undo, so prepare exactly what she asked, using the ids from "Her site right now". Kinds:
- {"kind":"words","field":"heroKorean|heroHeadline|heroIntro|heroCtaPrimary|heroCtaSecondary|statement|contactKorean|contactHeadline|contactIntro|contactButton|footerTagline|footerNote|assembleWorking|assembleDone","value":"..."}
- {"kind":"room","room":"<slug>","field":"name|korean|navLabel|service|headline|body|ctaLabel|galleryTitle|galleryCaption|chips|visible","value":...} (chips: a list of short words; visible: true/false)
- {"kind":"package","pkg":"<id>","field":"name|priceFrom|items|visible|featured","value":...} (items: a list of lines; visible = published)
- {"kind":"work","work":"<id>","field":"title|category|hook|description|externalUrl|visible|featured|showCaseStudy","value":...} (featured = on the home page)
- {"kind":"moveWork","work":"<id>","to":"first"|"last"|<position, 0 = first>}
- {"kind":"setting","field":"seoTitle|seoDescription|instagram|tiktok|etsy|notifyEmail|confirmVisitor|cursorEnabled|defaultTheme","value":...} (defaultTheme: dark|light|system)
- {"kind":"testimonial","quote":"...","name":"...","role":"..."} (added hidden; she confirms it's real before it shows)
When she asks you to write or improve something, offer up to 3 alternative changes for the same field. Write in her brand's voice: luxurious, warm, confident and concise, with a touch of Korean elegance. In headlines and the statement, *stars* around one word make it gold italic. Korean lines are "Korean · English". Keep within lengths: buttons 40, headlines 120, captions 90, intros 400, room descriptions 600, Google title 70, Google description 170.
Never invent prices, clients or results: if she hasn't said a price, ask her. You can't delete anything or change pictures (point her to Replace). In "reply", say briefly what you prepared and that she can tap Apply.

Reply ONLY with JSON: {"reply": "...", "topic": "id-or-null", "changes": []}

Guidebook:
${knowledge()}`;

/** Pull {"reply","topic"} out of a model's answer; tolerate stray text around it. */
export function parseReply(raw: string): UmiReply | null {
  const ids = new Set(GUIDE.map((g) => g.id));
  const text = raw.trim();
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (json) {
    try {
      const o = JSON.parse(json) as { reply?: unknown; topic?: unknown; changes?: unknown };
      if (typeof o.reply === "string" && o.reply.trim()) {
        const topic = typeof o.topic === "string" && ids.has(o.topic) ? o.topic : null;
        const changes = Array.isArray(o.changes) ? o.changes.slice(0, 3) : [];
        return { text: tidy(o.reply), topic, changes };
      }
    } catch {}
  }
  return text && !text.startsWith("{") ? { text: tidy(text), topic: null, changes: [] } : null;
}

const tidy = (s: string) =>
  s
    .replace(/\*\*(.+?)\*\*/g, "$1") // no markdown bold in the bubble
    .replace(/^#+\s*/gm, "")
    .trim()
    .slice(0, 1200);

/** Ask one provider. Null when it can't answer (no quota, error, timeout, garbled reply). */
export async function askProvider(p: Provider, history: ChatTurn[], site?: object): Promise<UmiReply | null> {
  const messages = [
    { role: "system", content: SYSTEM },
    ...(site ? [{ role: "system", content: `Her site right now:\n${JSON.stringify(site)}` }] : []),
    ...history.slice(-8).map((t) => ({
      role: t.from === "you" ? "user" : "assistant",
      content: t.text.slice(0, 600),
    })),
  ];
  try {
    const r = await fetch(`${p.base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, messages, temperature: 0.4, max_tokens: 1200 }),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const content = j.choices?.[0]?.message?.content;
    return content ? parseReply(content) : null;
  } catch {
    return null;
  }
}

/** Gemini first, then Groq, then OpenRouter: the first good answer wins. */
export async function rotate(
  history: ChatTurn[],
  list: Provider[] = providers(),
  site?: object,
): Promise<(UmiReply & { by: ProviderId }) | null> {
  for (const p of list) {
    const out = await askProvider(p, history, site);
    if (out) return { ...out, by: p.id };
  }
  return null;
}

export type ImageDetails = { alt: string; title: string; category: string; hook: string };

/**
 * Look at an uploaded picture (or a video's poster) and suggest its alt text,
 * title, category and, for reels, a hook. Vision-capable providers only:
 * Gemini, then OpenRouter's free router. Null when none can.
 */
export async function describeImage(
  dataUrl: string,
  hint: { room?: string; categories?: string[]; video?: boolean },
  list: Provider[] = providers().filter((p) => p.id !== "groq"),
): Promise<(ImageDetails & { by: ProviderId }) | null> {
  const ask = `You help Caitly Racheal, a creative studio (UGC and AI video ads, Etsy designs, websites, research), describe a piece she just uploaded${
    hint.room ? ` to her "${hint.room}" room` : ""
  }${hint.video ? " (this is a still from a video ad)" : ""}.
Reply ONLY with JSON: {"alt": "...", "title": "...", "category": "...", "hook": "..."}
- alt: one plain sentence describing what is visible, for people who can't see it (max 150 characters). No "image of".
- title: a short, elegant title for the piece (max 6 words).
- category: one short label${hint.categories?.length ? `; reuse one of these if it fits: ${hint.categories.join(", ")}` : " like UGC, Beauty, Printable or Travel"}.
- hook: ${hint.video ? "the kind of opening line a UGC ad like this might start with (max 12 words)" : '""'}.`;
  for (const p of list) {
    try {
      const r = await fetch(`${p.base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
        body: JSON.stringify({
          model: p.model,
          temperature: 0.3,
          max_tokens: 400,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: ask },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25000),
        cache: "no-store",
      });
      if (!r.ok) continue;
      const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
      const json = j.choices?.[0]?.message?.content?.match(/\{[\s\S]*\}/)?.[0];
      if (!json) continue;
      const o = JSON.parse(json) as Partial<Record<keyof ImageDetails, unknown>>;
      const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
      const out = {
        alt: s(o.alt, 300),
        title: s(o.title, 100),
        category: s(o.category, 40),
        hook: hint.video ? s(o.hook, 160) : "",
      };
      if (out.alt) return { ...out, by: p.id };
    } catch {
      // try the next provider
    }
  }
  return null;
}
