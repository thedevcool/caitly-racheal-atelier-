import { afterEach, describe, expect, it, vi } from "vitest";
import { isImage, rotate, VOICE_NOTE, type Provider } from "@/lib/umiAi";
import { speak, speakable, transcribe, wav } from "@/lib/umiVoice";

const P = (id: Provider["id"]): Provider => ({ id, base: `https://${id}.test`, key: id, model: "m" });
const PIC = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a picture she shares", () => {
  it("only real pictures pass", () => {
    expect(isImage(PIC)).toBe(true);
    expect(isImage("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isImage("https://evil.test/a.jpg")).toBe(false);
    expect(isImage(42)).toBe(false);
  });

  it("goes to a model that can see (not Groq's), with every picture in her message", async () => {
    const bodies: { host: string; body: { messages: { role: string; content: unknown }[] } }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        bodies.push({ host: new URL(url).host, body: JSON.parse(String(init.body)) });
        return ok({ choices: [{ message: { content: '{"reply":"What a lovely glow."}' } }] });
      }),
    );
    const out = await rotate(
      [{ from: "you", text: "What do you think?", images: [PIC, PIC] }],
      [P("groq"), P("gemini")],
      undefined,
      false,
    );
    expect(out?.by).toBe("gemini");
    expect(bodies.map((b) => b.host)).toEqual(["gemini.test"]); // Groq was skipped
    const last = bodies[0].body.messages.at(-1)!;
    expect(last.content).toEqual([
      { type: "text", text: "What do you think?" },
      { type: "image_url", image_url: { url: PIC } },
      { type: "image_url", image_url: { url: PIC } },
    ]);
  });
});

describe("voice chat", () => {
  it("asks for short, gentle spoken answers", async () => {
    let sent = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        sent = String(init.body);
        return ok({ choices: [{ message: { content: '{"reply":"Of course."}' } }] });
      }),
    );
    await rotate([{ from: "you", text: "hi" }], [P("gemini")], undefined, false, [], { voice: true });
    expect(sent).toContain(JSON.stringify(VOICE_NOTE).slice(1, -1));
  });

  it("reads replies without symbols or links", () => {
    expect(speakable("**Yes!** Open https://x.test now\n\n- Tap *Save*")).toBe("Yes! Open now. - Tap Save");
  });

  it("hears her with Groq's Whisper first, then Gemini", async () => {
    vi.stubEnv("GROQ_API_KEY", "q");
    vi.stubEnv("GEMINI_API_KEY", "g");
    const hosts: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        hosts.push(new URL(url).host);
        if (url.includes("groq")) return { ok: false, status: 429, json: async () => ({}) } as Response;
        return ok({ candidates: [{ content: { parts: [{ text: "Make my headline warmer" }] } }] });
      }),
    );
    expect(await transcribe(new Blob(["x"], { type: "audio/webm" }))).toBe("Make my headline warmer");
    expect(hosts).toEqual(["api.groq.com", "generativelanguage.googleapis.com"]);
  });

  it("speaks in Gemini's soft voice, as a playable WAV", async () => {
    vi.stubEnv("GEMINI_API_KEY", "g");
    let body = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        body = String(init.body);
        return ok({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: "AAAAAA==" } }],
              },
            },
          ],
        });
      }),
    );
    const audio = await speak("Hello Caitly");
    expect(audio?.subarray(0, 4).toString()).toBe("RIFF");
    expect(audio?.readUInt32LE(24)).toBe(24000);
    expect(body).toContain('"voiceName":"Achernar"');
    expect(body).toContain("calm, soothing");
  });

  it("stays quiet without a voice service (the phone's own voice reads instead)", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await speak("Hello")).toBeNull();
    expect(wav(Buffer.alloc(4)).length).toBe(48);
  });
});
