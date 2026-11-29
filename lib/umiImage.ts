import "server-only";
import sharp from "sharp";
import { db } from "./db";
import { createMediaFromBuffer } from "./media";

/**
 * Umi paints pictures. Claude (or whichever AI is answering) writes the art
 * direction; an image model paints it. Tried in turn, first good picture wins:
 *
 * 1. OpenRouter (OPENROUTER_API_KEY): OPENROUTER_IMAGE_MODEL if set, then
 *    whichever free picture models OpenRouter lists right now (free models
 *    come and go there, so they're looked up, never written in here).
 * 2. Cloudflare Workers AI, Flux (CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN;
 *    a free daily allowance). The most dependable free option.
 * 3. Pollinations (Flux, free, no account): a last resort, on unless
 *    POLLINATIONS=off. Pictures are requested as private.
 *
 * Every failure is noted with its real reason (never just "busy"), for her
 * and in the server log.
 */
export type Aspect = "16:9" | "4:5" | "1:1" | "9:16";
export type Painted = { data: Buffer; by: "openrouter" | "cloudflare" | "pollinations" };

const SIZE: Record<Aspect, [number, number]> = {
  "16:9": [1536, 864],
  "4:5": [1024, 1280],
  "1:1": [1152, 1152],
  "9:16": [864, 1536],
};

const pollinationsOn = () => process.env.POLLINATIONS?.trim().toLowerCase() !== "off";

export const canPaint = () =>
  !!process.env.OPENROUTER_API_KEY?.trim() ||
  (!!process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && !!process.env.CLOUDFLARE_API_TOKEN?.trim()) ||
  pollinationsOn();

/** A data: URL or a web address → the picture's bytes */
async function bytesOf(src: string): Promise<Buffer | null> {
  const m = src.match(/^data:image\/[a-z+]+;base64,(.+)$/);
  if (m) return Buffer.from(m[1], "base64");
  if (!/^https:\/\//.test(src)) return null;
  const r = await fetch(src, { signal: AbortSignal.timeout(20000) });
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
}

/** OpenRouter's free picture models right now (cached for an hour) */
let freeModels: { at: number; ids: string[] } | null = null;
export async function freeImageModels(key: string): Promise<string[]> {
  if (freeModels && Date.now() - freeModels.at < 3_600_000) return freeModels.ids;
  try {
    const r = await fetch("https://openrouter.ai/api/v1/models", {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!r.ok) return [];
    const j = (await r.json()) as {
      data?: {
        id: string;
        architecture?: { output_modalities?: string[] };
        pricing?: Record<string, string | undefined>;
      }[];
    };
    const free = (p: Record<string, string | undefined> = {}) =>
      Object.values(p).every((v) => v === undefined || Number(v) === 0);
    const ids = (j.data ?? [])
      .filter((m) => m.architecture?.output_modalities?.includes("image") && free(m.pricing))
      .map((m) => m.id)
      .slice(0, 4);
    freeModels = { at: Date.now(), ids };
    return ids;
  } catch {
    return [];
  }
}

const reasonOf = async (r: Response) => {
  try {
    const j = (await r.json()) as { error?: { message?: string } | string; errors?: { message?: string }[] };
    const m = typeof j.error === "string" ? j.error : (j.error?.message ?? j.errors?.[0]?.message);
    return `${r.status}${m ? ` ${String(m).slice(0, 140)}` : ""}`;
  } catch {
    return String(r.status);
  }
};

/** Milliseconds left for one attempt, within the whole picture's budget */
const slice = (deadline: number, most: number) => Math.max(0, Math.min(most, deadline - Date.now()));

async function viaOpenRouter(
  prompt: string,
  aspect: Aspect,
  why: string[],
  deadline: number,
): Promise<Buffer | null> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) return null;
  const chosen = process.env.OPENROUTER_IMAGE_MODEL?.trim();
  const models = [...new Set([chosen, ...(await freeImageModels(key))].filter(Boolean) as string[])];
  if (!models.length) {
    why.push("OpenRouter has no free picture model right now");
    return null;
  }
  for (const model of models.slice(0, 2)) {
    const ms = slice(deadline, 45_000);
    if (ms < 8000) break;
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
        signal: AbortSignal.timeout(ms),
        cache: "no-store",
      });
      if (!r.ok) {
        why.push(`OpenRouter ${model}: ${await reasonOf(r)}`);
        continue;
      }
      const j = (await r.json()) as {
        choices?: { message?: { images?: { image_url?: { url?: string } }[] } }[];
      };
      const url = j.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      const data = url ? await bytesOf(url) : null;
      if (data?.length) return data;
      why.push(`OpenRouter ${model}: answered without a picture`);
    } catch (e) {
      why.push(
        `OpenRouter ${model}: ${e instanceof Error && e.name === "TimeoutError" ? "took too long" : "unreachable"}`,
      );
    }
  }
  return null;
}

async function viaCloudflare(prompt: string, why: string[], deadline: number): Promise<Buffer | null> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !token) return null;
  const ms = slice(deadline, 40_000);
  if (ms < 5000) return null;
  try {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 8 }),
        signal: AbortSignal.timeout(ms),
        cache: "no-store",
      },
    );
    if (!r.ok) {
      why.push(`Cloudflare: ${await reasonOf(r)}`);
      return null;
    }
    const j = (await r.json()) as { result?: { image?: string } };
    if (j.result?.image) return Buffer.from(j.result.image, "base64");
    why.push("Cloudflare: answered without a picture");
    return null;
  } catch {
    why.push("Cloudflare: unreachable");
    return null;
  }
}

async function viaPollinations(
  prompt: string,
  aspect: Aspect,
  why: string[],
  deadline: number,
): Promise<Buffer | null> {
  const ms = slice(deadline, 50_000);
  if (ms < 8000) return null;
  if (!pollinationsOn()) return null;
  const [width, height] = SIZE[aspect];
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 1500))}?model=flux&width=${width}&height=${height}&nologo=true&private=true&enhance=false&seed=${Math.floor(Math.random() * 1e9)}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), cache: "no-store" });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) {
      why.push(`Pollinations: ${r.ok ? "answered without a picture" : r.status}`);
      return null;
    }
    const data = Buffer.from(await r.arrayBuffer());
    return data.length > 1000 ? data : null;
  } catch (e) {
    why.push(
      `Pollinations: ${e instanceof Error && e.name === "TimeoutError" ? "took too long" : "unreachable"}`,
    );
    return null;
  }
}

/**
 * Paint a picture: Cloudflare Flux first (dependable and quick, when its keys
 * are set), then OpenRouter's free models, then Pollinations. Each attempt is
 * time-limited and the whole picture has a budget (`ms`), so a slow service
 * never sinks the answer. Null if none can; `why` collects the real reasons
 * (they're also logged).
 */
export async function paint(
  prompt: string,
  aspect: Aspect = "16:9",
  why: string[] = [],
  ms = 110_000,
): Promise<Painted | null> {
  const p = prompt.trim().slice(0, 3000);
  if (!p) return null;
  const deadline = Date.now() + ms;
  const b = await viaCloudflare(`${p} (${aspect} composition)`, why, deadline);
  if (b) return { data: b, by: "cloudflare" };
  const a = await viaOpenRouter(p, aspect, why, deadline);
  if (a) return { data: a, by: "openrouter" };
  const c = await viaPollinations(p, aspect, why, deadline);
  if (c) return { data: c, by: "pollinations" };
  if (why.length) console.warn(`Umi: couldn't paint: ${why.join(" | ")}`);
  return null;
}

/** The reasons, in her words */
export function paintTrouble(why: string[]): string {
  const all = why.join(" ");
  if (/\b(401|403)\b/.test(all)) return "a picture service refused the key (ask your developer to check it)";
  if (/\b429\b/.test(all)) return "the free picture services have reached their limit for now";
  if (/no free picture model/.test(all) && !/Cloudflare|Pollinations/.test(all))
    return "OpenRouter has no free picture model at the moment";
  if (/took too long/.test(all)) return "the picture services took too long";
  return "the free picture services couldn’t paint it just now";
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
