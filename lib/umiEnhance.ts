import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db } from "./db";
import { createMediaFromBuffer } from "./media";

/**
 * Umi's darkroom: careful photo editing for a picture she shared. Light,
 * colour, clarity and size, the way a retoucher's first pass would, never
 * repainting what's in it. The result is a new picture in her media (the
 * original stays as it was).
 */

export const LOOKS = {
  /** balanced light and colour, a little clearer */
  natural: { bright: 1.03, sat: 1.06, gamma: 1.0, warm: 0, sharpen: 1.0 },
  /** lifted shadows, airy */
  bright: { bright: 1.12, sat: 1.05, gamma: 1.12, warm: 0, sharpen: 0.9 },
  /** golden, soft and inviting */
  warm: { bright: 1.05, sat: 1.08, gamma: 1.04, warm: 1, sharpen: 0.8 },
  /** punchy detail for products and text-free graphics */
  crisp: { bright: 1.02, sat: 1.1, gamma: 1.0, warm: 0, sharpen: 1.6 },
  /** gentle on skin: soft light, little sharpening */
  portrait: { bright: 1.06, sat: 1.03, gamma: 1.06, warm: 0.5, sharpen: 0.5 },
} as const;
export type Look = keyof typeof LOOKS;

async function original(url: string): Promise<Buffer> {
  if (url.startsWith("/uploads/")) return readFile(path.join(process.cwd(), "public", url));
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error("I couldn’t open that picture.");
  return Buffer.from(await r.arrayBuffer());
}

/** The edit itself (exported for tests): returns a WebP */
export async function develop(input: Buffer, look: Look = "natural"): Promise<Buffer> {
  const l = LOOKS[look] ?? LOOKS.natural;
  const img = sharp(input, { failOn: "none" }).rotate(); // upright, by its camera's own tag
  const meta = await img.metadata();
  const long = Math.max(meta.width ?? 0, meta.height ?? 0);
  // small pictures are enlarged (up to 2x, to about 2000px) so they hold up on her site
  const target = long && long < 2000 ? Math.min(long * 2, 2000) : Math.min(long || 2400, 2400);
  // Exposure: how bright it is now, lifted (or calmed) towards a well-exposed photo
  const stats = await sharp(input, { failOn: "none" }).stats();
  const mean = stats.channels.slice(0, 3).reduce((t, c) => t + c.mean, 0) / 3 || 128;
  const exposure = Math.min(1.45, Math.max(0.9, 128 / mean));
  let p = img
    .resize({ width: target, height: target, fit: "inside", kernel: "lanczos3", withoutEnlargement: false })
    .gamma(Math.max(1, l.gamma))
    .modulate({ brightness: exposure * l.bright, saturation: l.sat })
    .linear(1.06, -128 * 0.06); // a little contrast around the midtones
  // warmth: a touch more red, a touch less blue (colour stays true; tint() would wash it out)
  if (l.warm)
    p = p.recomb([
      [1 + 0.06 * l.warm, 0, 0],
      [0, 1 + 0.01 * l.warm, 0],
      [0, 0, 1 - 0.08 * l.warm],
    ]);
  p = p.sharpen({ sigma: 0.8 * l.sharpen, m1: 0.6, m2: 2.2 * l.sharpen });
  return p.webp({ quality: 90, smartSubsample: true }).toBuffer();
}

/** Enhance one of her pictures; returns the new one (and the original's link, to compare) */
export async function enhance(mediaId: string, look: string) {
  const media = await db.media.findUnique({ where: { id: mediaId } });
  if (!media || media.kind !== "IMAGE") throw new Error("I can only enhance photos, not videos.");
  const name = (look in LOOKS ? look : "natural") as Look;
  const out = await develop(await original(media.url), name);
  const made = await createMediaFromBuffer(out);
  const alt = media.alt ? `${media.alt} (enhanced)` : "Enhanced photo";
  await db.media.update({ where: { id: made.id }, data: { alt } });
  return { id: made.id, src: made.url, alt, was: media.url, look: name };
}
