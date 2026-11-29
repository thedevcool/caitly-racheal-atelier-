"use client";

import { upload } from "@vercel/blob/client";
import { registerUpload } from "@/app/admin/actions/media";
import { extFor, kindOf } from "@/lib/mediaRules";

export type Uploaded = { id: string; url: string; kind: "IMAGE" | "VIDEO" };

/** Uploads one file and returns its Media row. Blob in production, local route in development. */
export async function uploadFile(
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
