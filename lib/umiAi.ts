/**
 * Umi's AI brain for the admin guide chat (server only). Optional: with no key,
 * the chat simply uses the written guidebook (lib/guide.ts), exactly as before.
 *
 * Any provider with an OpenAI-style chat API works. Free options:
 * - gemini (default): a free key from Google AI Studio, no card needed.
 * - groq: a free GroqCloud key, no card needed.
 * - openrouter: a free OpenRouter key, with one of its free models.
 * Set AI_API_KEY (and AI_PROVIDER if not gemini). AI_MODEL overrides the model,
 * and AI_BASE_URL any other OpenAI-compatible service.
 *
 * Umi only ever sees what Caitly types into the chat (no visitor data, no
 * enquiries), and answers from the guidebook, so it stays accurate to her site.
 */
import { GUIDE } from "./guide";

export type ChatTurn = { from: "you" | "umi"; text: string };
export type UmiReply = { text: string; topic: string | null };

const PRESETS: Record<string, { base: string; model?: string }> = {
  gemini: { base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-flash-latest" },
  groq: { base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b" },
  openrouter: { base: "https://openrouter.ai/api/v1" }, // pick a free model with AI_MODEL (ids end in ":free")
};

export function aiConfig(env: Record<string, string | undefined> = process.env) {
  const key = env.AI_API_KEY?.trim();
  if (!key) return null;
  const preset = PRESETS[(env.AI_PROVIDER ?? "gemini").toLowerCase()] ?? PRESETS.gemini;
  const base = (env.AI_BASE_URL?.trim() || preset.base).replace(/\/+$/, "");
  const model = env.AI_MODEL?.trim() || preset.model;
  return model ? { key, base, model } : null;
}

/** The guidebook, compactly, as Umi's knowledge. */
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

/** Pull {"reply","topic"} out of the model's answer; tolerate stray text around it. */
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

/** Ask Umi. Returns null when there's no key or the service can't answer (the chat then uses the guidebook). */
export async function askUmi(history: ChatTurn[]): Promise<UmiReply | null> {
  const cfg = aiConfig();
  if (!cfg) return null;
  const messages = [
    { role: "system", content: SYSTEM },
    ...history.slice(-8).map((t) => ({
      role: t.from === "you" ? "user" : "assistant",
      content: t.text.slice(0, 600),
    })),
  ];
  try {
    const r = await fetch(`${cfg.base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, messages, temperature: 0.3, max_tokens: 500 }),
      signal: AbortSignal.timeout(20000),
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
