import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { parseReply } from "@/lib/umiAi";
import { develop, LOOKS } from "@/lib/umiEnhance";
import { validSubscription } from "@/lib/umiPush";

/** a small, dim, slightly blue test photo */
const dim = () =>
  sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 60, g: 66, b: 84 } } })
    .composite([
      {
        input: Buffer.from(
          '<svg width="400" height="300"><rect x="80" y="60" width="240" height="180" fill="rgb(120,110,100)"/></svg>',
        ),
      },
    ])
    .jpeg()
    .toBuffer();

const brightness = async (b: Buffer) =>
  (await sharp(b).stats()).channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;

describe("Umi's darkroom (enhancing her photos)", () => {
  it("brightens a dim photo, enlarges a small one, and keeps it a photo (WebP)", async () => {
    const before = await dim();
    const after = await develop(before, "bright");
    const meta = await sharp(after).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(800); // twice the size, up to 2000px
    expect(await brightness(after)).toBeGreaterThan(await brightness(before));
  });

  it("warm leans golden without washing out the colour", async () => {
    const out = await develop(await dim(), "warm");
    const [r, , b] = (await sharp(out).stats()).channels;
    const [r0, , b0] = (await sharp(await develop(await dim(), "natural")).stats()).channels;
    expect(r.mean - b.mean).toBeGreaterThan(r0.mean - b0.mean);
    expect(Object.keys(LOOKS)).toEqual(["natural", "bright", "warm", "crisp", "portrait"]);
  });

  it("crops to her feed's shape, and cools yellow light when asked", async () => {
    const out = await develop(await dim(), "portrait", { crop: "4:5", warmth: -1 });
    const m = await sharp(out).metadata();
    expect(m.width! / m.height!).toBeCloseTo(4 / 5, 2);
    const [r, , b] = (await sharp(out).stats()).channels;
    const [r0, , b0] = (await sharp(await develop(await dim(), "portrait", { crop: "4:5" })).stats())
      .channels;
    expect(r.mean - b.mean).toBeLessThan(r0.mean - b0.mean);
  });

  it("reads Umi's enhance requests", () => {
    const out = parseReply(
      JSON.stringify({
        reply: "Brightened!",
        enhance: [{ media: "m1", look: "bright" }, { media: "m2" }, { nope: 1 }],
      }),
    );
    expect(out?.enhance).toEqual([
      { media: "m1", look: "bright" },
      { media: "m2", look: "natural" },
    ]);
  });
});

describe("notifications", () => {
  it("only accepts a real push subscription", () => {
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "k", auth: "a" } };
    expect(validSubscription(sub)).toBe(true);
    expect(validSubscription({ ...sub, endpoint: "http://evil.test" })).toBe(false);
    expect(validSubscription({ endpoint: sub.endpoint })).toBe(false);
    expect(validSubscription(null)).toBe(false);
  });
});
