import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const claude = vi.hoisted(() => ({ reply: null as string | null, calls: [] as unknown[] }));
vi.mock("@/lib/umiClaude", () => ({
  claudeOn: () => true,
  askClaude: async (opts: unknown) => {
    claude.calls.push(opts);
    return claude.reply;
  },
  askClaudeAboutImage: async () => claude.reply,
}));

import { describeImage, rotate, type Provider } from "@/lib/umiAi";
import { paint, paintTrouble } from "@/lib/umiImage";

const gemini: Provider = { id: "gemini", base: "https://gemini.test", key: "g", model: "m" };
const ok = (content: string) =>
  ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) }) as Response;

beforeEach(() => {
  claude.reply = null;
  claude.calls = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("Claude goes first", () => {
  it("answers when it can, with the site as fresh context after the cached instructions", async () => {
    claude.reply = '{"reply":"Done.","topic":"words","changes":[{"kind":"words"}],"images":[]}';
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const out = await rotate([{ from: "you", text: "change my headline" }], [gemini], { words: {} }, true);
    expect(out).toMatchObject({ text: "Done.", topic: "words", by: "claude" });
    expect(f).not.toHaveBeenCalled(); // no other provider needed
    const opts = claude.calls[0] as { context?: string; effort?: string; messages: unknown[] };
    expect(opts.context).toContain("Her site right now");
    expect(opts.effort).toBe("medium");
    expect(opts.messages).toEqual([{ role: "user", content: "change my headline" }]);
  });

  it("silently hands over to the next provider when Claude can't answer (e.g. credits used up)", async () => {
    claude.reply = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ok('{"reply":"From Gemini.","topic":null}')),
    );
    const out = await rotate([{ from: "you", text: "hi there friend" }], [gemini], undefined, true);
    expect(out).toMatchObject({ text: "From Gemini.", by: "gemini" });
  });

  it("starts Claude's conversation with her message, never Umi's", async () => {
    claude.reply = '{"reply":"ok","topic":null}';
    await rotate(
      [
        { from: "umi", text: "Hi Caitly!" },
        { from: "you", text: "write me a tagline" },
      ],
      [],
      undefined,
      true,
    );
    expect((claude.calls[0] as { messages: { role: string }[] }).messages[0].role).toBe("user");
  });

  it("reads uploads with Claude first", async () => {
    claude.reply = '{"alt":"Serum on silk","title":"Glow","category":"Beauty","hook":""}';
    const out = await describeImage("data:image/jpeg;base64,AAAA", {}, [gemini], true);
    expect(out).toEqual({ alt: "Serum on silk", title: "Glow", category: "Beauty", hook: "", by: "claude" });
  });

  it("takes a picture request from the answer", async () => {
    claude.reply =
      '{"reply":"Here’s a new hero.","topic":null,"changes":[],"images":[{"use":"hero","prompt":"silk","alt":"Silk","aspect":"16:9"}]}';
    const out = await rotate([{ from: "you", text: "make a new hero picture" }], [], {}, true);
    expect(out?.images).toEqual([{ use: "hero", prompt: "silk", alt: "Silk", aspect: "16:9" }]);
  });
});

describe("painting pictures", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });
  const png = Buffer.from("fake-png").toString("base64");

  const models = {
    data: [
      {
        id: "free/painter",
        architecture: { output_modalities: ["image"] },
        pricing: { prompt: "0", completion: "0", image: "0" },
      },
      {
        id: "paid/painter",
        architecture: { output_modalities: ["image"] },
        pricing: { prompt: "0.000001", completion: "0" },
      },
      {
        id: "free/writer",
        architecture: { output_modalities: ["text"] },
        pricing: { prompt: "0", completion: "0" },
      },
    ],
  };
  const res = (body: unknown, status = 200, type = "application/json") =>
    ({
      ok: status < 300,
      status,
      headers: new Headers({ "content-type": type }),
      json: async () => body,
      arrayBuffer: async () => new Uint8Array(Buffer.alloc(2000, 1)).buffer,
    }) as unknown as Response;

  it("looks up OpenRouter's free picture models (never a stale list), and paints with one", async () => {
    process.env.OPENROUTER_API_KEY = "o";
    process.env.POLLINATIONS = "off";
    const f = vi.fn(async (url: string) =>
      url.endsWith("/models")
        ? res(models)
        : res({
            choices: [{ message: { images: [{ image_url: { url: `data:image/png;base64,${png}` } }] } }],
          }),
    );
    vi.stubGlobal("fetch", f);
    const out = await paint("ivory silk", "16:9");
    expect(out?.by).toBe("openrouter");
    expect(out?.data.toString()).toBe("fake-png");
    const call = f.mock.calls.find((c) => String(c[0]).includes("chat/completions")) as unknown as [
      string,
      RequestInit,
    ];
    const body = JSON.parse(String(call[1].body));
    expect(body.model).toBe("free/painter"); // free, makes pictures: not the paid one, not a writer
    expect(body.modalities).toEqual(["image", "text"]);
    expect(body.image_config).toEqual({ aspect_ratio: "16:9" });
  });

  it("falls back to Cloudflare, then Pollinations, and says the real reason when nothing can paint", async () => {
    process.env.OPENROUTER_API_KEY = "o";
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc";
    process.env.CLOUDFLARE_API_TOKEN = "tok";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/models")
          ? res(models)
          : url.includes("cloudflare")
            ? res({ result: { image: png } })
            : res({ error: { message: "No endpoints found" } }, 404),
      ),
    );
    expect((await paint("silk"))?.by).toBe("cloudflare");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/models")
          ? res(models)
          : url.includes("pollinations")
            ? res(null, 200, "image/jpeg")
            : res({}, 503),
      ),
    );
    expect((await paint("silk"))?.by).toBe("pollinations");

    process.env.POLLINATIONS = "off";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/models") ? res(models) : res({ error: "Rate limit exceeded" }, 429),
      ),
    );
    const why: string[] = [];
    expect(await paint("silk", "16:9", why)).toBeNull();
    expect(why.join(" ")).toMatch(/429/);
    expect(paintTrouble(why)).toMatch(/limit/);
    expect(await paint("   ")).toBeNull();
  });
});

describe("Claude teaches the free models", () => {
  it("shows a free model Claude's past answers to similar questions, as examples to follow", async () => {
    claude.reply = null; // Claude's credits are used up
    const f = vi.fn(async () => ok('{"reply":"From Gemini, Claude-style.","topic":null}'));
    vi.stubGlobal("fetch", f);
    const examples = [{ question: "How do I set my prices?", answer: "Go to Packages and tap Edit." }];
    const out = await rotate(
      [{ from: "you", text: "how do I price things" }],
      [gemini],
      undefined,
      true,
      examples,
    );
    expect(out?.by).toBe("gemini");
    const body = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    const notes = body.messages
      .filter((m: { role: string }) => m.role === "system")
      .map((m: { content: string }) => m.content);
    expect(notes.join("\n")).toContain("Q: How do I set my prices?\nA: Go to Packages and tap Edit.");
  });

  it("knows Umi is her personal AI, for anything, including CaitlyGen", async () => {
    claude.reply = '{"reply":"Sure.","topic":null}';
    await rotate([{ from: "you", text: "help me plan a CaitlyGen video" }], [], undefined, true);
    const system = (claude.calls[0] as { system: string }).system;
    expect(system).toContain("personal AI");
    expect(system).toContain("caitlygen.getojaa.com");
  });
});
