import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  vi.resetModules();
});

// a portrait flyer, 1080 × 1350 (4:5)
const flyer = () =>
  sharp({ create: { width: 1080, height: 1350, channels: 3, background: { r: 240, g: 200, b: 210 } } })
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

describe("editing a picture she shares (a flyer, a product photo)", () => {
  it("asks Gemini for only her change, keeping the rest and the picture's own shape", async () => {
    process.env.GEMINI_API_KEY = "g";
    process.env.GEMINI_IMAGE_EDIT = "on";
    const f = vi.fn(async () =>
      res({ candidates: [{ content: { parts: [{ inlineData: { data: png } }] } }] }),
    );
    vi.stubGlobal("fetch", f);
    const { paintFrom } = await import("@/lib/umiImage");
    const change = 'Change the line "Fragrance for Every You" to "Fragrance for Every Story"';
    const out = await paintFrom(change, "16:9", { data: await flyer(), url: null }, [], 60_000, "edit");
    expect(out?.by).toBe("gemini");
    const body = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    const text = body.contents[0].parts[1].text as string;
    expect(text).toMatch(/^Edit the attached image\. Make only the change/);
    expect(text).toMatch(/spelled exactly/);
    expect(text).toContain(change);
    expect(text).not.toMatch(/keep her face/);
    expect(body.generationConfig.imageConfig).toBeUndefined(); // keeps its own shape
  });

  it("free: Pollinations Kontext at the picture's own shape", async () => {
    delete process.env.GEMINI_IMAGE_EDIT;
    delete process.env.OPENROUTER_API_KEY;
    const f = vi.fn(async () => res(null, 200, "image/jpeg"));
    vi.stubGlobal("fetch", f);
    const { paintFrom } = await import("@/lib/umiImage");
    const out = await paintFrom(
      "make the background gold",
      "16:9",
      { data: await flyer(), url: "https://example.com/flyer.jpg" },
      [],
      60_000,
      "edit",
    );
    expect(out?.by).toBe("pollinations");
    const url = String((f.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain("model=kontext");
    expect(url).toContain(encodeURIComponent("Edit the attached image"));
    expect(url).toMatch(/width=1024&height=1280/);
  });

  it("knows the nearest shape for any picture", async () => {
    const { nearestAspect } = await import("@/lib/umiImage");
    expect(nearestAspect(1080, 1350)).toBe("4:5");
    expect(nearestAspect(1080, 1920)).toBe("9:16");
    expect(nearestAspect(1920, 1080)).toBe("16:9");
    expect(nearestAspect(1000, 1000)).toBe("1:1");
  });

  it("Umi is told it can edit pictures, how, and to be honest about lettering", async () => {
    const { SYSTEM } = await import("@/lib/umiAi");
    expect(SYSTEM).toMatch(/"edit": "<that picture's media id>"/);
    expect(SYSTEM).toMatch(/Never say you can't edit a picture or a flyer/);
    expect(SYSTEM).toMatch(/check the spelling before printing/);
  });
});
