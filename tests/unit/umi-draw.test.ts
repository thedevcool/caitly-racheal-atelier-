import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { safeSvg } from "@/lib/umiDraw";

const ok = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><defs><linearGradient id="g"><stop offset="0" stop-color="#f6f1e8"/><stop offset="1" stop-color="#d4b47a"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/><circle cx="80" cy="45" r="20" fill="#1a1715" opacity="0.4"/></svg>`;

describe("Claude's drawings", () => {
  it("keep plain drawing, even with stray words around it, and turn into a picture", async () => {
    const svg = safeSvg(`Here you go:\n${ok}\nEnjoy`);
    expect(svg).toBe(ok);
    const webp = await sharp(Buffer.from(svg!)).webp().toBuffer();
    expect((await sharp(webp).metadata()).width).toBe(160);
  });

  it("refuse anything that could run code or fetch something", () => {
    for (const bad of [
      ok.replace("<rect", "<script>alert(1)</script><rect"),
      ok.replace("<rect", '<rect onload="x()"'),
      ok.replace("<rect", '<image href="https://evil.test/a.png"/><rect'),
      ok.replace("<rect", '<a href="javascript:x"><circle r="1"/></a><rect'),
      ok.replace('fill="url(#g)"', 'fill="url(https://evil.test/x)"'),
      ok.replace("<rect", "<foreignObject><div/></foreignObject><rect"),
      "no drawing here",
    ])
      expect(safeSvg(bad)).toBeNull();
    // a DOCTYPE (with its entities) before the drawing is simply left behind
    expect(safeSvg(`<!DOCTYPE svg [<!ENTITY x "y">]>${ok}`)).toBe(ok);
  });
});
