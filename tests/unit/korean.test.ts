import { afterEach, describe, expect, it, vi } from "vitest";
import { joinPair, splitPair } from "@/lib/korean";
import { toKorean } from "@/lib/translate";

describe("Korean · English lines", () => {
  it.each([
    ["숨을 불어넣다 · to breathe life into", "숨을 불어넣다", "to breathe life into", " · "],
    ["아름다움은 팔린다 — beauty sells", "아름다움은 팔린다", "beauty sells", " — "],
    ["상영관", "상영관", "", " · "],
    ["just English", "", "just English", " · "],
  ])("splits %j", (line, ko, en, sep) => {
    expect(splitPair(line)).toEqual({ ko, en, sep });
  });

  it("joins them back, keeping the separator", () => {
    expect(joinPair("완성", "Now imagine it’s your brand.")).toBe("완성 · Now imagine it’s your brand.");
    expect(joinPair("아름다움은 팔린다", "beauty sells", " — ")).toBe("아름다움은 팔린다 — beauty sells");
    expect(joinPair("", "only English")).toBe("only English");
    expect(joinPair("한국어", " ")).toBe("한국어");
  });

  it("round-trips every seeded line", () => {
    for (const line of [
      "숨을 불어넣다 · to breathe life into",
      "함께 만들어요 · let’s make something",
      "숨을 불어넣는 중 · Rebranding this page, live",
      "완성 · Now imagine it’s your brand.",
      "아름다움은 팔린다 — beauty sells",
    ]) {
      const { ko, en, sep } = splitPair(line);
      expect(joinPair(ko, en, sep)).toBe(line);
    }
  });
});

describe("toKorean", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });
  const reply = (body: unknown, ok = true) =>
    vi.fn<(url: string) => Promise<Response>>(async () => ({ ok, json: async () => body }) as Response);

  it("uses Google when a key is set", async () => {
    process.env.GOOGLE_TRANSLATE_API_KEY = "k";
    const f = reply({ data: { translations: [{ translatedText: "아름다움은 팔린다." }] } });
    vi.stubGlobal("fetch", f);
    expect(await toKorean("beauty sells")).toEqual({ text: "아름다움은 팔린다", by: "google" });
    expect(String(f.mock.calls[0][0])).toContain("translation.googleapis.com");
  });

  it("falls back to the free service without a key", async () => {
    delete process.env.GOOGLE_TRANSLATE_API_KEY;
    const f = reply({ responseStatus: 200, responseData: { translatedText: "상영실" } });
    vi.stubGlobal("fetch", f);
    expect(await toKorean("The Screening Room")).toEqual({ text: "상영실", by: "mymemory" });
    expect(String(f.mock.calls[0][0])).toContain("langpair=en|ko");
  });

  it("returns null when the free quota is used up, the service fails, or it's switched off", async () => {
    delete process.env.GOOGLE_TRANSLATE_API_KEY;
    vi.stubGlobal(
      "fetch",
      reply({
        responseStatus: 200,
        responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS" },
      }),
    );
    expect(await toKorean("hello")).toBeNull();
    vi.stubGlobal("fetch", reply({}, false));
    expect(await toKorean("hello")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect(await toKorean("hello")).toBeNull();
    process.env.TRANSLATE_PROVIDER = "off";
    expect(await toKorean("hello")).toBeNull();
    expect(await toKorean("   ")).toBeNull();
  });
});
