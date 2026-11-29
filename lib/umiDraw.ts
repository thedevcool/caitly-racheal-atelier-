import "server-only";
import sharp from "sharp";
import { askClaude, claudeOn } from "./umiClaude";
import type { Aspect } from "./umiImage";

/**
 * Claude draws: vector graphics (SVG) for things like patterns, soft
 * backgrounds, ornaments, dividers, monograms and simple line illustrations.
 * Nothing photo-like (that's for the image services in lib/umiImage.ts).
 *
 * The drawing is checked (no scripts, links or outside files) and turned
 * into a WebP picture before it's saved, so the site never stores SVG.
 * No lettering: the server has no fonts to draw text with.
 */
export const canDraw = claudeOn;

const SIZE: Record<Aspect, [number, number]> = {
  "16:9": [1600, 900],
  "4:5": [1200, 1500],
  "1:1": [1400, 1400],
  "9:16": [900, 1600],
};

const SYSTEM = `You are a vector illustrator for Caitly Racheal Atelier, a luxurious creative studio (palette: ink #0b0b0c and #1a1715, ivory #f6f1e8 and #ede6da, champagne gold #d4b47a and #e2c48d, soft blush #e59a8a; mood: editorial, silk and light, quiet Korean elegance).
Draw exactly what is asked as one SVG. Rules:
- Reply with ONLY the SVG, starting with <svg and ending with </svg>. No explanation, no code fences.
- Use the exact width, height and viewBox given. Fill the whole canvas (start with a full background).
- Shapes, paths, gradients, patterns, filters (blur, turbulence) and opacity are all welcome: aim for refined, layered and beautiful, not clip-art.
- No text, letters or numbers at all. No <script>, <foreignObject>, <image>, links, or anything from outside the SVG. No event attributes.
- Keep it compact: under 20 KB (use patterns, gradients and repetition rather than thousands of shapes).`;

/** Only plain drawing: anything that could run code or fetch something is refused */
export function safeSvg(raw: string): string | null {
  const svg = raw.match(/<svg[\s\S]*<\/svg>/i)?.[0];
  if (!svg || svg.length > 200_000) return null;
  if (/<(script|foreignObject|image|iframe|use\b[^>]*href\s*=\s*["'](?!#))/i.test(svg)) return null;
  if (/\son\w+\s*=/i.test(svg)) return null;
  if (/(href|src)\s*=\s*["']\s*(?!#)/i.test(svg)) return null;
  if (/url\(\s*["']?\s*(?!#)/i.test(svg)) return null;
  if (/<!ENTITY|<!DOCTYPE/i.test(svg)) return null;
  return svg;
}

/** Claude's drawing as a WebP picture, or null (no credits, declined, or it didn't pass the checks) */
export async function draw(
  prompt: string,
  aspect: Aspect = "16:9",
): Promise<{ data: Buffer; by: "claude" } | null> {
  if (!canDraw()) return null;
  const [w, h] = SIZE[aspect];
  const raw = await askClaude({
    system: SYSTEM,
    effort: "low",
    maxTokens: 12000,
    messages: [
      {
        role: "user",
        content: `Canvas: width="${w}" height="${h}" viewBox="0 0 ${w} ${h}".\nDraw: ${prompt.slice(0, 2000)}`,
      },
    ],
  });
  const svg = raw && safeSvg(raw);
  if (!svg) return null;
  try {
    const data = await sharp(Buffer.from(svg), { density: 144 })
      .resize({ width: w * 1.5, height: h * 1.5, fit: "cover" })
      .webp({ quality: 88 })
      .toBuffer();
    return { data, by: "claude" };
  } catch {
    return null;
  }
}
