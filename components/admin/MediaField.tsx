"use client";

import { useId, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { registerUpload } from "@/app/admin/actions/media";
import { describeUpload } from "@/app/admin/actions/umi";
import type { ImageDetails } from "@/lib/umiAi";
import { checkFile, extFor, kindOf } from "@/lib/mediaRules";
import { useFieldError } from "./AdminForm";

export type MediaValue = { id: string; url: string; kind: "IMAGE" | "VIDEO"; alt: string } | null;

type Props = {
  label: string;
  /** Hidden input names: `${name}Id`, `${name}Alt`, and for video `${name}PosterId` */
  name: string;
  value: MediaValue;
  poster?: MediaValue;
  allowVideo?: boolean;
  storage: "blob" | "local";
  hint?: string;
  /** after an upload, Umi also suggests the piece's title, category and hook (the Work editor) */
  suggestDetails?: boolean;
};

type Uploaded = { id: string; url: string; kind: "IMAGE" | "VIDEO" };

/** Uploads one file and returns its Media row. Blob in production, local route in development. */
async function send(
  file: File,
  storage: "blob" | "local",
  onProgress: (p: number) => void,
): Promise<Uploaded> {
  if (storage === "blob") {
    const kind = kindOf(file.type);
    const name = `atelier/${crypto.randomUUID()}.${extFor[file.type] ?? "bin"}`;
    const blob = await upload(name, file, {
      access: "public",
      handleUploadUrl: "/api/admin/upload",
      clientPayload: kind ?? "image",
      contentType: file.type,
      multipart: file.size > 8 * 1024 * 1024,
      onUploadProgress: (e) => onProgress(e.percentage),
    });
    const r = await registerUpload(blob.url);
    if (!r.ok) throw new Error(r.error);
    return r;
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append("file", file);
    xhr.open("POST", "/api/admin/upload-local");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress((e.loaded / e.total) * 100);
    xhr.onload = () => {
      const json = JSON.parse(xhr.responseText || "{}");
      if (xhr.status >= 200 && xhr.status < 300) resolve(json);
      else reject(new Error(json.error ?? "Upload failed. Please try again."));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.send(form);
  });
}

export function MediaField({
  label,
  name,
  value,
  poster: initialPoster,
  allowVideo,
  storage,
  hint,
  suggestDetails,
}: Props) {
  const id = useId();
  const [media, setMedia] = useState(value);
  const [poster, setPoster] = useState(initialPoster ?? null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const posterRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const altError = useFieldError(`${name}Alt`);
  // Umi looking at the upload: "looking", then its suggestions (or nothing if no AI can see images)
  const [umi, setUmi] = useState<"looking" | ImageDetails | null>(null);

  /** Umi describes a new picture (or a video's poster): fills empty alt text, suggests the rest */
  async function look(imageId: string, video: boolean) {
    const form = fileRef.current?.form;
    const room = form?.elements.namedItem("roomId");
    const roomName = room instanceof HTMLSelectElement ? room.selectedOptions[0]?.text : undefined;
    setUmi("looking");
    const d = await describeUpload(imageId, { room: roomName, video }).catch(() => null);
    if (!d) return setUmi(null);
    const alt = form?.elements.namedItem(`${name}Alt`);
    if (alt instanceof HTMLInputElement && !alt.value.trim()) {
      alt.value = d.alt;
      alt.dispatchEvent(new Event("input", { bubbles: true }));
    }
    setUmi(suggestDetails && (d.title || d.category || d.hook) ? d : null);
  }
  function applySuggestions(d: ImageDetails) {
    const form = fileRef.current?.form;
    for (const [field, value] of [
      ["title", d.title],
      ["category", d.category],
      ["hook", d.hook],
    ] as const) {
      const el = form?.elements.namedItem(field);
      if (value && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    setUmi(null);
  }
  const posterError = useFieldError(`${name}PosterId`);

  async function take(file: File | undefined, asPoster = false) {
    if (!file) return;
    const problem = checkFile(file, allowVideo && !asPoster ? true : false);
    if (problem) return setError(problem);
    setError(null);
    setProgress(0);
    try {
      const m = await send(file, storage, setProgress);
      if (asPoster) {
        setPoster({ ...m, alt: "" });
        void look(m.id, true);
      } else {
        // A new file needs its own description; the old alt text described the old image
        setMedia({ ...m, alt: "" });
        if (m.kind === "IMAGE") {
          setPoster(null);
          void look(m.id, false);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      setProgress(null);
    }
  }

  /** Poster from the paused video's current frame */
  async function useFrame() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return setError("Play the video to the frame you want, then try again.");
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
    if (blob) await take(new File([blob], "poster.jpg", { type: "image/jpeg" }), true);
  }

  return (
    <div className={altError || error ? "a-field a-media has-error" : "a-field a-media"}>
      <span className="a-label" id={`${id}-label`}>
        {label}
      </span>
      <input type="hidden" name={`${name}Id`} value={media?.id ?? ""} />
      {allowVideo && <input type="hidden" name={`${name}PosterId`} value={poster?.id ?? ""} />}

      <div
        className={drag ? "a-drop is-over" : "a-drop"}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          take(e.dataTransfer.files[0]);
        }}
      >
        {media ? (
          media.kind === "VIDEO" ? (
            <video
              ref={videoRef}
              src={media.url}
              poster={poster?.url}
              controls
              playsInline
              crossOrigin="anonymous"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media.url} alt="" />
          )
        ) : (
          <p className="a-drop-empty">Drop a file here, or choose one</p>
        )}
        {progress !== null && (
          <div
            className="a-progress"
            role="progressbar"
            aria-valuenow={Math.round(progress)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-labelledby={`${id}-label`}
          >
            <span style={{ transform: `scaleX(${progress / 100})` }} />
          </div>
        )}
      </div>

      <div className="a-media-actions">
        <button
          type="button"
          className="a-btn ghost"
          onClick={() => fileRef.current?.click()}
          disabled={progress !== null}
        >
          {media ? "Replace" : "Choose file"}
        </button>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept={
            allowVideo
              ? "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"
              : "image/jpeg,image/png,image/webp,image/avif"
          }
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
          aria-labelledby={`${id}-label`}
        />
      </div>
      <p className="a-hint">
        {hint ??
          (allowVideo
            ? "JPG, PNG, WebP or AVIF up to 10 MB; MP4 or WebM up to 80 MB."
            : "JPG, PNG, WebP or AVIF, up to 10 MB.")}
      </p>
      {error && (
        <p className="a-error" role="alert">
          {error}
        </p>
      )}

      {umi === "looking" && (
        <p className="a-umi-look" role="status">
          ✦ Umi is looking at your picture…
        </p>
      )}
      {umi && umi !== "looking" && (
        <div className="a-umi-suggest" role="status">
          <p>
            <b>✦ Umi suggests</b>
          </p>
          <ul>
            {umi.title && <li>Title: {umi.title}</li>}
            {umi.category && <li>Category: {umi.category}</li>}
            {umi.hook && <li>Hook: {umi.hook}</li>}
          </ul>
          <div className="a-umi-suggest-acts">
            <button type="button" className="a-btn small" onClick={() => applySuggestions(umi)}>
              Use these
            </button>
            <button type="button" className="a-btn ghost small" onClick={() => setUmi(null)}>
              No thanks
            </button>
          </div>
        </div>
      )}
      {media && (
        <div className="a-field">
          <label htmlFor={`${id}-alt`}>Describe it for people who can’t see it (alt text)</label>
          <input
            id={`${id}-alt`}
            name={`${name}Alt`}
            defaultValue={media.alt}
            key={media.id}
            required
            maxLength={300}
            aria-invalid={!!altError || undefined}
            aria-describedby={altError ? `${id}-alt-error` : undefined}
            placeholder="e.g. Rose-gold serum bottle on wet silk"
          />
          {altError && (
            <p className="a-error" id={`${id}-alt-error`}>
              {altError}
            </p>
          )}
        </div>
      )}

      {media?.kind === "VIDEO" && (
        <div className={posterError ? "a-poster has-error" : "a-poster"}>
          <span className="a-label">Poster (the still shown before it plays)</span>
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster.url} alt="" />
          ) : (
            <p className="a-hint">Videos need a poster.</p>
          )}
          <div className="a-media-actions">
            <button type="button" className="a-btn ghost" onClick={useFrame} disabled={progress !== null}>
              Use the current frame
            </button>
            <button
              type="button"
              className="a-btn ghost"
              onClick={() => posterRef.current?.click()}
              disabled={progress !== null}
            >
              Upload a poster
            </button>
            <input
              ref={posterRef}
              type="file"
              hidden
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(e) => {
                take(e.target.files?.[0], true);
                e.target.value = "";
              }}
            />
          </div>
          {posterError && <p className="a-error">{posterError}</p>}
        </div>
      )}
    </div>
  );
}
