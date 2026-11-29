import { afterEach, describe, expect, it, vi } from "vitest";
import { parseReply, providers, rotate, type Provider } from "@/lib/umiAi";
import { closestTopic, CONFIDENT, GUESS, learnable, rank, tokens, type Memory } from "@/lib/umiBrain";

describe("the provider rotation", () => {
  it("uses only providers with a key, always Gemini → Groq → OpenRouter", () => {
    expect(providers({})).toEqual([]);
    expect(
      providers({ OPENROUTER_API_KEY: "o", GEMINI_API_KEY: "g", GROQ_API_KEY: "q" }).map((p) => p.id),
    ).toEqual(["gemini", "groq", "openrouter"]);
    expect(providers({ OPENROUTER_API_KEY: "o" })).toEqual([
      { id: "openrouter", base: "https://openrouter.ai/api/v1", key: "o", model: "openrouter/free" },
    ]);
    expect(providers({ GROQ_API_KEY: "q", GROQ_MODEL: "my-model" })[0].model).toBe("my-model");
  });

  const P = (id: Provider["id"]): Provider => ({ id, base: `https://${id}.test`, key: id, model: "m" });
  afterEach(() => vi.unstubAllGlobals());

  it("silently passes a question on when a provider fails, and the first good answer wins", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(new URL(url).host);
        if (url.includes("gemini")) return { ok: false, json: async () => ({}) } as Response; // over its limit
        if (url.includes("groq")) throw new Error("down");
        return {
          ok: true,
          json: async () => ({
            choices: [{ message: { content: '{"reply":"Open Packages.","topic":"prices"}' } }],
          }),
        } as Response;
      }),
    );
    const out = await rotate(
      [{ from: "you", text: "how do I set prices" }],
      [P("gemini"), P("groq"), P("openrouter")],
    );
    expect(out).toEqual({
      text: "Open Packages.",
      topic: "prices",
      changes: [],
      images: [],
      by: "openrouter",
    });
    expect(calls).toEqual(["gemini.test", "groq.test", "openrouter.test"]);
  });

  it("stops at the first provider that answers", async () => {
    const f = vi.fn(
      async () =>
        ({
          ok: true,
          json: async () => ({ choices: [{ message: { content: "Tap Save changes." } }] }),
        }) as Response,
    );
    vi.stubGlobal("fetch", f);
    const out = await rotate([{ from: "you", text: "hi there friend" }], [P("gemini"), P("groq")]);
    expect(out?.by).toBe("gemini");
    expect(f).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.messages[0].content).toContain("[prices] How do I set my prices?");
  });

  it("returns null when every provider is unavailable (Umi falls back)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({}) }) as Response),
    );
    expect(await rotate([{ from: "you", text: "x" }], [P("gemini"), P("groq"), P("openrouter")])).toBeNull();
    expect(await rotate([{ from: "you", text: "x" }], [])).toBeNull();
  });
});

describe("reading a provider's answer", () => {
  it("takes the reply and a real guidebook topic, ignoring made-up ones and stray text", () => {
    expect(parseReply('{"reply":"Go to Packages.","topic":"prices"}')).toEqual({
      text: "Go to Packages.",
      topic: "prices",
      changes: [],
      images: [],
    });
    expect(parseReply('Sure!\n```json\n{"reply":"Hi **there**","topic":"warp-drive"}\n```')).toEqual({
      text: "Hi there",
      topic: null,
      changes: [],
      images: [],
    });
    expect(parseReply("Tap Save changes.")).toEqual({
      text: "Tap Save changes.",
      topic: null,
      changes: [],
      images: [],
    });
    expect(parseReply("")).toBeNull();
    expect(parseReply('{"reply": ""}')).toBeNull();
  });
});

describe("Umi AI (its own memory)", () => {
  const mem = (id: string, question: string): Memory => ({
    id,
    question,
    answer: `answer ${id}`,
    topic: null,
  });
  const memories = [
    mem("prices", "How do I change the price of a package?"),
    mem("video", "How can I upload a new reel video?"),
    mem("hero", "How do I replace the big picture on the home page?"),
    mem("email", "Why am I not getting enquiry emails?"),
  ];

  it("normalises words so different phrasings meet", () => {
    expect(tokens("Updating my photos")).toEqual(tokens("change picture"));
    expect(tokens("the prices of packages")).toEqual(tokens("price price"));
  });

  it("answers a rephrased question it has learned, confidently", () => {
    const [top] = rank("how can I edit my package prices", memories);
    expect(top.memory.id).toBe("prices");
    expect(top.score).toBeGreaterThanOrEqual(CONFIDENT);
    expect(rank("upload a reel", memories)[0].memory.id).toBe("video");
  });

  it("isn't confident about something new, so it asks the providers", () => {
    const [top] = rank("how do I add a testimonial from a client", memories);
    expect(top.score).toBeLessThan(CONFIDENT);
    expect(rank("what's the weather like today", memories)[0].score).toBeLessThan(GUESS);
  });

  it("ignores one-word questions and learns only clear, standalone ones", () => {
    expect(rank("prices", memories)).toEqual([]);
    expect(learnable("How do I set my prices?", 0)).toBe(true);
    expect(learnable("and then?", 0)).toBe(false);
    expect(learnable("How do I set my prices?", 2)).toBe(false); // a follow-up depends on the chat
  });
});

describe("every answer gets Show me how and Take me there", () => {
  it("links an AI answer to the closest guidebook topic when the provider named none", () => {
    expect(closestTopic("how can I change what my prices are")).toBe("prices");
    expect(closestTopic("my reel won't upload")).toBe("video");
    expect(closestTopic("where do new client briefs show up")).toBe("enquiries");
    // or from the answer, when the question alone is vague
    expect(closestTopic("help me with this", "Go to Testimonials and add their words.")).toBe("testimonial");
  });

  it("links nothing when the guidebook has nothing related", () => {
    expect(closestTopic("what's the weather like today")).toBeNull();
  });
});
