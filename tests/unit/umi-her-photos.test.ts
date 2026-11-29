import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  vi.resetModules();
});

const selfie = () =>
  sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 140, g: 100, b: 80 } } })
    .jpeg()
    .toBuffer();
const png = Buffer.alloc(2000, 7).toString("base64");
const res = (body: unknown, status = 200, type = "application/json") =>
  ({
    ok: status < 300,
    status,
    headers: new Headers({ "content-type": type }),
    json: async () => body,
    arrayBuffer: async () => new Uint8Array(Buffer.alloc(2000, 1)).buffer,
  }) as unknown as Response;

describe("her, in a new picture (from her own photo)", () => {
  it("uses Gemini's photo model first when she switched it on, sending her photo with the scene", async () => {
    process.env.GEMINI_API_KEY = "g";
    process.env.GEMINI_IMAGE_EDIT = "on";
    const f = vi.fn(async () =>
      res({ candidates: [{ content: { parts: [{ inlineData: { data: png } }] } }] }),
    );
    vi.stubGlobal("fetch", f);
    const { paintFrom } = await import("@/lib/umiImage");
    const out = await paintFrom("in a luxury car at golden hour", "4:5", { data: await selfie(), url: null });
    expect(out?.by).toBe("gemini");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("gemini-2.5-flash-image:generateContent");
    const body = JSON.parse(String(init.body));
    expect(body.contents[0].parts[0].inline_data.mime_type).toBe("image/jpeg");
    expect(body.contents[0].parts[1].text).toMatch(/keep her face/);
    expect(body.generationConfig.imageConfig).toEqual({ aspectRatio: "4:5" });
  });

  it("without it: free OpenRouter models that take a photo, then Pollinations Kontext with the photo's link", async () => {
    process.env.OPENROUTER_API_KEY = "o";
    delete process.env.GEMINI_IMAGE_EDIT;
    const models = {
      data: [
        {
          id: "free/editor",
          architecture: { input_modalities: ["text", "image"], output_modalities: ["image"] },
          pricing: { prompt: "0" },
        },
        {
          id: "free/painter",
          architecture: { input_modalities: ["text"], output_modalities: ["image"] },
          pricing: { prompt: "0" },
        },
      ],
    };
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        seen.push(url);
        if (url.endsWith("/models")) return res(models);
        if (url.includes("openrouter")) return res({ error: { message: "busy" } }, 503);
        return res(null, 200, "image/jpeg");
      }),
    );
    const { paintFrom } = await import("@/lib/umiImage");
    const why: string[] = [];
    const out = await paintFrom(
      "at the sea",
      "4:5",
      { data: await selfie(), url: "https://x.public.blob.vercel-storage.com/me.webp" },
      why,
    );
    expect(out?.by).toBe("pollinations");
    expect(seen.some((u) => u.includes("chat/completions"))).toBe(true); // tried free/editor (it takes a photo)
    expect(seen.find((u) => u.includes("pollinations"))).toMatch(
      /model=kontext&image=https%3A%2F%2Fx\.public/,
    );
    expect(why.join(" ")).toMatch(/free\/editor: 503/);
  });

  it("says why when nothing can, and never fetches a photo with no public link", async () => {
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_IMAGE_EDIT;
    const f = vi.fn(async () => res({}, 500));
    vi.stubGlobal("fetch", f);
    const { paintFrom } = await import("@/lib/umiImage");
    expect(await paintFrom("at the sea", "1:1", { data: await selfie(), url: null })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
