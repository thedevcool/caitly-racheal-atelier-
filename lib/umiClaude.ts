import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * Claude, Umi's first choice whenever ANTHROPIC_API_KEY is set (official
 * Anthropic SDK). Everything here returns null instead of throwing, so the
 * caller simply moves on to the next provider (Gemini → Groq → OpenRouter).
 * That includes the day the credits run out.
 *
 * - Model: Claude Opus 5.5 (override with CLAUDE_MODEL).
 * - Thinking is adaptive (always on for this model); `effort` sets how hard it
 *   thinks: low for quick answers, medium for writing and changes.
 * - The long, unchanging part of the instructions (Umi's role + the guidebook)
 *   is cached, so each later message costs a fraction to send.
 * - Server-side fallbacks: if a request is declined by a safety check, the API
 *   retries it on another model in the same call.
 * - Anthropic doesn't train on API data by default, which is why private
 *   things (enquiries) only ever go to Claude.
 */
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL?.trim() || "claude-opus-5-5";

export const claudeOn = () => !!process.env.ANTHROPIC_API_KEY?.trim();

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic({ maxRetries: 1, timeout: 60_000 }));

type Effort = "low" | "medium" | "high";

/** The text of a reply, or null when declined, cut off or empty. */
function textOf(m: Anthropic.Beta.BetaMessage): string | null {
  if (m.stop_reason === "refusal" || m.stop_reason === "max_tokens") return null;
  const text = m.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  return text || null;
}

/**
 * One request. `system` is the stable, cached part; `context` (the site as it
 * is now) changes every time, so it sits after the cache breakpoint.
 */
export type Source = { title: string; url: string };

/** Claude can look things up: web search, and reading the pages it finds */
const WEB_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  { type: "web_search_20260209", name: "web_search", max_uses: 5 },
  { type: "web_fetch_20260209", name: "web_fetch", max_uses: 4 },
];

/** The pages Claude searched and read, for "Sources" under the answer */
function sourcesOf(content: Anthropic.Beta.BetaContentBlock[], into: Source[]) {
  const add = (url: unknown, title: unknown) => {
    if (typeof url !== "string" || !/^https?:\/\//.test(url) || into.some((x) => x.url === url)) return;
    into.push({
      url,
      title: typeof title === "string" && title.trim() ? title.trim().slice(0, 140) : new URL(url).hostname,
    });
  };
  for (const b of content) {
    if (b.type === "text")
      for (const c of b.citations ?? []) if ("url" in c) add(c.url, "title" in c ? c.title : null);
  }
  // nothing cited: the search results it was given
  if (!into.length)
    for (const b of content)
      if (b.type === "web_search_tool_result" && Array.isArray(b.content))
        for (const r of b.content.slice(0, 4)) if (r.type === "web_search_result") add(r.url, r.title);
}

export async function askClaude(opts: {
  system: string;
  context?: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  effort?: Effort;
  maxTokens?: number;
  /** let Claude search the web and read pages; what it used lands in `sources` */
  web?: boolean;
  sources?: Source[];
}): Promise<string | null> {
  if (!claudeOn()) return null;
  try {
    const messages = [...opts.messages];
    let response: Anthropic.Beta.BetaMessage | null = null;
    // a long search can pause; carry on where it left off (a few times at most)
    for (let turn = 0; turn < 4; turn++) {
      response = await claude().beta.messages.create(
        {
          model: CLAUDE_MODEL,
          max_tokens: opts.maxTokens ?? 8000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: opts.effort ?? "low" },
          ...(opts.web ? { tools: WEB_TOOLS } : {}),
          system: [
            { type: "text", text: opts.system, cache_control: { type: "ephemeral" } },
            ...(opts.context ? [{ type: "text" as const, text: opts.context }] : []),
          ],
          messages,
        },
        { timeout: opts.web ? 150_000 : 60_000 },
      );
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content });
    }
    if (!response) return null;
    if (opts.web && opts.sources) sourcesOf(response.content, opts.sources);
    return textOf(response);
  } catch (error) {
    // Out of credits, a bad key, rate limits, outages: let the next provider answer
    if (error instanceof Anthropic.APIError) console.warn(`Umi: Claude unavailable (${error.status})`);
    else console.warn("Umi: Claude unavailable");
    return null;
  }
}

/** Ask about a picture (base64), e.g. to describe an upload. */
export async function askClaudeAboutImage(
  prompt: string,
  image: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif" },
): Promise<string | null> {
  return askClaude({
    system:
      "You describe images for Caitly Racheal’s creative studio website. Reply exactly in the format asked.",
    effort: "low",
    maxTokens: 2000,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
          { type: "text", text: prompt },
        ],
      },
    ],
  });
}
