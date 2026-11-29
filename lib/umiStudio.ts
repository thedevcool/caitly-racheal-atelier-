import "server-only";
import sharp from "sharp";
import { db } from "./db";
import { createMediaFromBuffer } from "./media";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from "./mediaRules";
import { CAITLYGEN_URL, cgCall, cgOn, CgError } from "./caitlygen";

/**
 * Umi ⇄ CaitlyGen, the parts that live on the portfolio's side: news about
 * her videos (polled, or pushed by the studio's webhook), and bringing a
 * finished video into her portfolio. See lib/caitlygen.ts for the connection.
 */

export const studioUrl = (videoId: string) => `${CAITLYGEN_URL}/videos/${encodeURIComponent(videoId)}`;

/** The events worth telling her about in the chat */
const NEWS = new Set(["script_ready", "rendered", "failed"]);
const CURSOR = "caitlygen-cursor";

type Event = { video_id?: unknown; type?: unknown; event?: unknown; at?: unknown };

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

async function titleOf(videoId: string): Promise<string> {
  try {
    const { data } = await cgCall("get_video", { video_id: videoId, include_thumbnail: false });
    return str((data as { title?: unknown })?.title, 120) || "Your video";
  } catch {
    return "Your video";
  }
}

/** Keep one piece of news (each event once, however it arrived). */
export async function recordEvent(e: Event): Promise<boolean> {
  const videoId = str(e.video_id, 80);
  const kind = str(e.type ?? e.event, 40);
  const at = str(e.at, 40);
  if (!videoId || !NEWS.has(kind)) return false;
  const key = `${videoId}:${kind}:${at}`;
  if (await db.umiNotice.findUnique({ where: { key }, select: { id: true } })) return false;
  const title = await titleOf(videoId);
  await db.umiNotice.create({ data: { key, videoId, kind, title } }).catch(() => {}); // a twin arrived first
  if (kind === "rendered") await remember(videoId).catch(() => {});
  return true;
}

/** Ask the studio what's new since last time (the first time only marks where we are). */
export async function pollUpdates(): Promise<void> {
  if (!cgOn()) return;
  const saved = await db.umiKV.findUnique({ where: { key: CURSOR } });
  const cursor = typeof saved?.value === "string" ? saved.value : undefined;
  const { data } = await cgCall("get_updates", cursor ? { cursor } : {});
  const d = data as { cursor?: unknown; events?: unknown };
  if (cursor && Array.isArray(d.events)) for (const e of d.events.slice(0, 50)) await recordEvent(e as Event);
  if (typeof d.cursor === "string")
    await db.umiKV.upsert({
      where: { key: CURSOR },
      create: { key: CURSOR, value: d.cursor },
      update: { value: d.cursor },
    });
}

/** What CaitlyGen learned about a finished video, kept in what Umi knows (one note per video and version). */
async function remember(videoId: string) {
  const { data } = await cgCall("get_portfolio_summary", { video_id: videoId });
  const s = data as { title?: unknown; memory_note?: unknown; version?: unknown; tags?: unknown };
  const note = str(s.memory_note, 1200);
  if (!note) return s;
  const question = `CaitlyGen video “${str(s.title, 120)}” (${videoId}, version ${String(s.version ?? 1)})`;
  if (!(await db.umiMemory.findFirst({ where: { question }, select: { id: true } })))
    await db.umiMemory.create({ data: { question, answer: note, source: "caitlygen", doing: false } });
  return s;
}

async function download(url: string, max: number): Promise<Buffer> {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new CgError("That video’s link isn’t secure.");
  const r = await fetch(u, { signal: AbortSignal.timeout(120_000), cache: "no-store" });
  if (!r.ok)
    throw new CgError("I couldn’t download that video from CaitlyGen. Its link may have expired: try again.");
  const size = Number(r.headers.get("content-length") ?? 0);
  if (size > max) throw new CgError("That file is too big for your portfolio.");
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > max) throw new CgError("That file is too big for your portfolio.");
  return data;
}

type Version = {
  n?: unknown;
  download_url?: unknown;
  web_url?: unknown;
  poster_url?: unknown;
  bytes?: unknown;
};

/**
 * Bring a finished CaitlyGen video into her media: the latest version (its
 * web-sized copy when the original is over 80 MB) and its full-size poster.
 * Returns what's needed to add it as a new piece.
 */
export async function importVideo(videoId: string) {
  const [{ data: v }, summary] = await Promise.all([
    cgCall("get_video", { video_id: videoId, include_thumbnail: false }),
    remember(videoId).catch(() => null),
  ]);
  const video = v as { status?: unknown; title?: unknown; versions?: unknown; thumbnail_url?: unknown };
  if (video.status !== "done")
    throw new CgError("That video isn’t finished yet. Once it’s done in CaitlyGen, ask me again.");
  const versions = (Array.isArray(video.versions) ? video.versions : []) as Version[];
  const latest = versions.reduce<Version | null>((a, b) => (!a || Number(b.n) > Number(a.n) ? b : a), null);
  const src = str(latest?.web_url, 2000) || str(latest?.download_url, 2000);
  if (!src) throw new CgError("CaitlyGen didn’t give me that video’s file.");
  const media = await createMediaFromBuffer(await download(src, MAX_VIDEO_BYTES));

  let posterId: string | null = null;
  const posterUrl = str(latest?.poster_url, 2000) || str(video.thumbnail_url, 2000);
  if (posterUrl) {
    try {
      let img = await download(posterUrl, 40 * 1024 * 1024);
      if (img.length > MAX_IMAGE_BYTES || !/^(\xff\xd8|\x89PNG)/.test(img.subarray(0, 4).toString("latin1")))
        img = await sharp(img)
          .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 86 })
          .toBuffer();
      posterId = (await createMediaFromBuffer(img)).id;
    } catch {
      // the piece still works without a poster
    }
  }
  const s = (summary ?? {}) as {
    title?: unknown;
    hook?: unknown;
    product?: unknown;
    tags?: unknown;
    angle?: unknown;
  };
  const title = str(s.title, 100) || str(video.title, 100) || "New video";
  await db.media.update({ where: { id: media.id }, data: { alt: title } });
  return {
    media: media.id,
    poster: posterId,
    title,
    hook: str(s.hook, 160),
    category: str(s.product, 40),
    description: str(s.angle, 400),
  };
}

/**
 * A photo the studio edited (edit_photo), brought into her media: PNG kept as
 * it is (transparent backgrounds survive) when it's within the size limit,
 * anything else as a high-quality WebP (which keeps transparency too).
 */
export async function importPhoto(resultUrl: string, alt: string) {
  let data = await download(resultUrl, 40 * 1024 * 1024);
  const isPng = data.subarray(0, 4).toString("latin1") === "\x89PNG";
  if (!isPng || data.length > MAX_IMAGE_BYTES)
    data = await sharp(data)
      .resize({ width: 4096, height: 4096, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90, alphaQuality: 100 })
      .toBuffer();
  const media = await createMediaFromBuffer(data);
  await db.media.update({ where: { id: media.id }, data: { alt: alt.slice(0, 300) } });
  return { id: media.id, src: media.url, alt };
}

/** News she hasn't seen yet (newest last), marked as seen */
export async function takeNews() {
  const news = await db.umiNotice.findMany({
    where: { seenAt: null },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  if (news.length)
    await db.umiNotice.updateMany({
      where: { id: { in: news.map((n) => n.id) } },
      data: { seenAt: new Date() },
    });
  return news.map((n) => ({ videoId: n.videoId, kind: n.kind, title: n.title, url: studioUrl(n.videoId) }));
}
