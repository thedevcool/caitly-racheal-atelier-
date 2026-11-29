import "server-only";
import sharp from "sharp";
import { db } from "./db";
import { createMediaFromBuffer } from "./media";

/**
 * Umi paints pictures. Claude (or whichever AI is answering) writes the art
 * direction; an image model paints it. Tried in turn, first good picture wins:
 *
 * 1. OpenRouter's free image models (uses OPENROUTER_API_KEY, already set).
 *    OPENROUTER_IMAGE_MODEL picks a specific one; otherwise a short list of
 *    free image models is tried. Free models come and go on OpenRouter.
 * 2. Cloudflare Workers AI, Flux (CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN;
 *    a free daily allowance).
 *
 * Claude itself can't make pictures (it reads them), and Google's image models
 * have no free tier, which is why these two.
 */
export type Aspect = "16:9" | "4:5" | "1:1" | "9:16";
export type Painted = { data: Buffer; by: "openrouter" | "cloudflare" };

const OPENROUTER_FREE_IMAGE_MODELS = [
  "google/gemini-2.5-flash-image-preview:free",
  "x-ai/grok-imagine-image-quality:free",
];

export const canPaint = () =>
  !!process.env.OPENROUTER_API_KEY?.trim() ||
  (!!process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && !!process.env.CLOUDFLARE_API_TOKEN?.trim());

/** A data: URL or a web address → the picture's bytes */
async function bytesOf(src: string): Promise<Buffer | null> {
  const m = src.match(/^data:image\/[a-z+]+;base64,(.+)$/);
  if (m) return Buffer.from(m[1], "base64");
  if (!/^https:\/\//.test(src)) return null;
  const r = await fetch(src, { signal: AbortSignal.timeout(20000) });
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
}

async function viaOpenRouter(prompt: string, aspect: Aspect): Promise<Buffer | null> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) return null;
  const models = [process.env.OPENROUTER_IMAGE_MODEL?.trim(), ...OPENROUTER_FREE_IMAGE_MODELS].filter(
    Boolean,
  ) as string[];
  for (const model of [...new Set(models)]) {
    try {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          modalities: ["image", "text"],
          image_config: { aspect_ratio: aspect },
          messages: [{ role: "user", content: prompt }],
        }),
        signal: AbortSignal.timeout(90000),
        cache: "no-store",
      });
      if (!r.ok) continue;
      const j = (await r.json()) as {
        choices?: { message?: { images?: { image_url?: { url?: string } }[] } }[];
      };
      const url = j.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      const data = url ? await bytesOf(url) : null;
      if (data?.length) return data;
    } catch {
      // try the next model
    }
  }
  return null;
}

async function viaCloudflare(prompt: string): Promise<Buffer | null> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !token) return null;
  try {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 8 }),
        signal: AbortSignal.timeout(90000),
        cache: "no-store",
      },
    );
    if (!r.ok) return null;
    const j = (await r.json()) as { result?: { image?: string } };
    return j.result?.image ? Buffer.from(j.result.image, "base64") : null;
  } catch {
    return null;
  }
}

/** Paint a picture: OpenRouter's free models, then Cloudflare Flux. Null if none can. */
export async function paint(prompt: string, aspect: Aspect = "16:9"): Promise<Painted | null> {
  const p = prompt.trim().slice(0, 3000);
  if (!p) return null;
  const a = await viaOpenRouter(p, aspect);
  if (a) return { data: a, by: "openrouter" };
  const b = await viaCloudflare(`${p} (${aspect} composition)`);
  if (b) return { data: b, by: "cloudflare" };
  return null;
}

/** Save a painted picture like any upload (WebP, up to 2400px), with its alt text. */
export async function savePainted(data: Buffer, alt: string) {
  const webp = await sharp(data)
    .rotate()
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer();
  const media = await createMediaFromBuffer(webp);
  return db.media.update({ where: { id: media.id }, data: { alt: alt.trim().slice(0, 300) } });
}
