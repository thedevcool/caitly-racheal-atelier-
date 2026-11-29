"use client";

import { uploadFile } from "@/components/admin/uploadFile";
import { checkFile, kindOf } from "@/lib/mediaRules";

/**
 * A photo or video she shares with Umi. It's uploaded straight away, in full
 * quality, to her media (like an upload in Work), so Umi can put it on her
 * site when she asks. Umi looks at a smaller copy (`eye`); for a video, a
 * frame from it, which also becomes its poster.
 */
export type Shared = {
  /** her media id */
  id: string;
  kind: "IMAGE" | "VIDEO";
  name: string;
  /** a small preview, kept in her chat history */
  thumb: string;
  /** what Umi looks at */
  eye: string;
  /** a video's poster frame (media id) */
  poster?: string;
};

export const MAX_SHARE = 4;

async function jpeg(src: CanvasImageSource, w: number, h: number, max: number) {
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs get white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toFile = (canvas: HTMLCanvasElement, name: string, quality: number) =>
  new Promise<File>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(new File([b], name, { type: "image/jpeg" })) : reject(new Error())),
      "image/jpeg",
      quality,
    ),
  );

async function loadImage(file: Blob) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A frame from a video, a second in (or its first frame) */
async function frameOf(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await new Promise<void>((resolve, reject) => {
      v.onloadeddata = () => resolve();
      v.onerror = () => reject(new Error("video"));
    });
    await new Promise<void>((resolve) => {
      v.onseeked = () => resolve();
      v.currentTime = Math.min(1, (v.duration || 2) / 2);
      setTimeout(resolve, 3000);
    });
    return jpeg(v, v.videoWidth, v.videoHeight, 1600);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shareFile(
  file: File,
  storage: "blob" | "local",
  onProgress: (p: number) => void,
): Promise<Shared> {
  const heic = /\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type);
  const kind = heic ? "image" : kindOf(file.type);
  if (!kind) throw new Error("Please choose a photo (JPG, PNG, WebP) or a video (MP4, WebM).");

  if (kind === "video") {
    const problem = checkFile(file, true);
    if (problem) throw new Error(problem);
    const frame = await frameOf(file).catch(() => null);
    const poster = frame
      ? await uploadFile(await toFile(frame, "poster.jpg", 0.86), storage, () => {})
      : null;
    const media = await uploadFile(file, storage, onProgress);
    const eye = frame
      ? (await jpeg(frame, frame.width, frame.height, 1024)).toDataURL("image/jpeg", 0.8)
      : "";
    const thumb = frame
      ? (await jpeg(frame, frame.width, frame.height, 480)).toDataURL("image/jpeg", 0.7)
      : "";
    return { id: media.id, kind: "VIDEO", name: file.name, thumb, eye, poster: poster?.id };
  }

  const img = await loadImage(file).catch(() => null);
  if (!img) throw new Error("I couldn’t open that picture. Try a JPG, PNG or a screenshot.");
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  // the original when it's a type and size the site takes, else a high-quality JPEG of it
  const original =
    !heic && !checkFile(file, false)
      ? file
      : await toFile(await jpeg(img, w, h, 2800), file.name.replace(/\.\w+$/, "") + ".jpg", 0.9);
  const media = await uploadFile(original, storage, onProgress);
  return {
    id: media.id,
    kind: "IMAGE",
    name: file.name,
    eye: (await jpeg(img, w, h, 1280)).toDataURL("image/jpeg", 0.8),
    thumb: (await jpeg(img, w, h, 480)).toDataURL("image/jpeg", 0.7),
  };
}
