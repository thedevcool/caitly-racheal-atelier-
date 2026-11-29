import { afterEach, describe, expect, it, vi } from "vitest";
import { aiConfig, askUmi, parseReply } from "@/lib/umiAi";

describe("Umi's AI settings", () => {
  it("is off without a key, so the chat uses the guidebook", () => {
    expect(aiConfig({})).toBeNull();
  });

  it("defaults to Gemini's free tier, and knows Groq", () => {
    expect(aiConfig({ AI_API_KEY: "k" })).toEqual({
      key: "k",
      base: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-flash-latest",
    });
    expect(aiConfig({ AI_API_KEY: "k", AI_PROVIDER: "groq" })?.base).toBe("https://api.groq.com/openai/v1");
  });

  it("needs a model for OpenRouter, and takes any OpenAI-compatible address", () => {
    expect(aiConfig({ AI_API_KEY: "k", AI_PROVIDER: "openrouter" })).toBeNull();
    expect(
      aiConfig({
        AI_API_KEY: "k",
        AI_PROVIDER: "openrouter",
        AI_MODEL: "some/model:free",
      })?.model,
    ).toBe("some/model:free");
    expect(
      aiConfig({
        AI_API_KEY: "k",
        AI_BASE_URL: "https://example.test/v1/",
        AI_MODEL: "m",
      }),
    ).toEqual({ key: "k", base: "https://example.test/v1", model: "m" });
  });
});

describe("reading Umi's answer", () => {
  it("takes the reply and a real guidebook topic", () => {
    expect(parseReply('{"reply":"Go to Packages and tap Edit.","topic":"prices"}')).toEqual({
      text: "Go to Packages and tap Edit.",
      topic: "prices",
    });
  });

  it("ignores made-up topics and stray text around the JSON", () => {
    expect(parseReply('Sure!\n```json\n{"reply":"Hi **there**","topic":"warp-drive"}\n```')).toEqual({
      text: "Hi there",
      topic: null,
    });
  });

  it("accepts a plain answer, and rejects empty or broken ones", () => {
    expect(parseReply("Tap Save changes.")).toEqual({ text: "Tap Save changes.", topic: null });
    expect(parseReply("")).toBeNull();
    expect(parseReply('{"reply": ""}')).toBeNull();
  });
});

describe("askUmi", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it("returns null without a key (no network call)", async () => {
    delete process.env.AI_API_KEY;
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await askUmi([{ from: "you", text: "hi" }])).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("sends the guidebook and the chat, and returns the answer", async () => {
    process.env.AI_API_KEY = "secret";
    delete process.env.AI_PROVIDER;
    const f = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          json: async () => ({
            choices: [{ message: { content: '{"reply":"Open Words.","topic":"words"}' } }],
          }),
        }) as Response,
    );
    vi.stubGlobal("fetch", f);
    const out = await askUmi([{ from: "you", text: "how do I change my headline?" }]);
    expect(out).toEqual({ text: "Open Words.", topic: "words" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer secret");
    const body = JSON.parse(String(init.body));
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("[prices] How do I set my prices?");
    expect(body.messages.at(-1)).toEqual({ role: "user", content: "how do I change my headline?" });
  });

  it("returns null when the service fails, so the chat falls back", async () => {
    process.env.AI_API_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({}) }) as Response),
    );
    expect(await askUmi([{ from: "you", text: "hi" }])).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect(await askUmi([{ from: "you", text: "hi" }])).toBeNull();
  });
});
