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
export type UmiReply = { text: string; topic: string | null };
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
- Reply ONLY with JSON: {"reply": "...", "topic": "id-or-null"}

Guidebook:
${knowledge()}`;

/** Pull {"reply","topic"} out of a model's answer; tolerate stray text around it. */
export function parseReply(raw: string): UmiReply | null {
  const ids = new Set(GUIDE.map((g) => g.id));
  const text = raw.trim();
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (json) {
    try {
      const o = JSON.parse(json) as { reply?: unknown; topic?: unknown };
      if (typeof o.reply === "string" && o.reply.trim()) {
        const topic = typeof o.topic === "string" && ids.has(o.topic) ? o.topic : null;
        return { text: tidy(o.reply), topic };
      }
    } catch {}
  }
  return text && !text.startsWith("{") ? { text: tidy(text), topic: null } : null;
}

const tidy = (s: string) =>
  s
    .replace(/\*\*(.+?)\*\*/g, "$1") // no markdown bold in the bubble
    .replace(/^#+\s*/gm, "")
    .trim()
    .slice(0, 1200);

/** Ask one provider. Null when it can't answer (no quota, error, timeout, garbled reply). */
export async function askProvider(p: Provider, history: ChatTurn[]): Promise<UmiReply | null> {
  const messages = [
    { role: "system", content: SYSTEM },
    ...history.slice(-8).map((t) => ({
      role: t.from === "you" ? "user" : "assistant",
      content: t.text.slice(0, 600),
    })),
  ];
  try {
    const r = await fetch(`${p.base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, messages, temperature: 0.3, max_tokens: 500 }),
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
): Promise<(UmiReply & { by: ProviderId }) | null> {
  for (const p of list) {
    const out = await askProvider(p, history);
    if (out) return { ...out, by: p.id };
  }
  return null;
}
