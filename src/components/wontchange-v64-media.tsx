import React, { useEffect, useRef, useState } from "react";
import { fileExtension } from "@/lib/upload-media";
import type { Client } from "./wontchange-all-in-one";

export const CHAT_MEDIA_LIMIT = 50 * 1024 * 1024;
export const CHAT_MEDIA_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};
const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);

function mediaMime(file: Pick<File, "type"> & { name?: string }) {
  const mime = file.type.toLowerCase().split(";")[0].trim();
  if (mime === "image/jpg") return "image/jpeg";
  if (mime === "video/x-quicktime") return "video/quicktime";
  if (mime && mime !== "application/octet-stream") return mime;
  const extension = fileExtension(file.name);
  if (extension === "heic" || extension === "heif") return "image/" + extension;
  return Object.keys(CHAT_MEDIA_TYPES).find(
    (type) => CHAT_MEDIA_TYPES[type] === extension || (extension === "jpeg" && type === "image/jpeg"),
  ) ?? "";
}

export function validateChatMedia(file: Pick<File, "size" | "type"> & { name?: string }) {
  const mime = mediaMime(file);
  if (file.size <= 0 || file.size > CHAT_MEDIA_LIMIT) throw new Error("Photos and videos must be non-empty and no larger than 50 MB.");
  if (!Object.hasOwn(CHAT_MEDIA_TYPES, mime)) throw new Error("Choose a JPG, PNG, WebP, GIF, MP4, WebM or MOV file.");
  return mime.startsWith("image/") ? "image" : "video";
}

export async function prepareChatMedia(file: File) {
  if (!HEIC_TYPES.has(mediaMime(file))) {
    validateChatMedia(file);
    return file;
  }
  if (file.size <= 0 || file.size > CHAT_MEDIA_LIMIT) {
    throw new Error("Photos must be non-empty and no larger than 50 MB.");
  }

  const url = URL.createObjectURL(file.slice(0, file.size, mediaMime(file)));
  let converted: Blob | null;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image conversion unavailable");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    converted = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  } catch {
    converted = null;
  } finally {
    URL.revokeObjectURL(url);
  }
  if (!converted) throw new Error("This browser can’t open this HEIC photo. Export a JPEG copy from Photos and try again.");
  const jpeg = new File([converted], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  validateChatMedia(jpeg);
  return jpeg;
}
export async function sendChatMedia(db: Client, chatId: string, userId: string, file: File, caption: string) {
  validateChatMedia(file);
  const mime = mediaMime(file);
  if (caption.trim().length > 1000) throw new Error("Captions must be no longer than 1,000 characters.");
  const path = `${userId}/wc64-chat/${chatId}/${crypto.randomUUID()}.${CHAT_MEDIA_TYPES[mime]}`;
  const bucket = db.storage.from("media");
  const upload = await bucket.upload(path, file, { contentType: mime, upsert: false });
  if (upload.error) throw new Error("Attachment upload failed: " + upload.error.message);
  try {
    const sent = await db.rpc("wc64_send_media", { p_chat: chatId, p_path: path, p_mime: mime, p_body: caption.trim() });
    if (sent.error) throw new Error("Attachment could not be sent: " + sent.error.message);
    return sent.data;
  } catch (error) {
    await bucket.remove([path]).catch(() => undefined);
    throw error;
  }
}

export function ChatMedia({ client, path, kind }: { client: Client; path: string; kind: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const pendingUrl = useRef<string | null>(null);
  const resumeTime = useRef<number | null>(null);

  function applyPendingUrl() {
    if (!pendingUrl.current) return;
    resumeTime.current = video.current?.currentTime ?? null;
    setUrl(pendingUrl.current);
    pendingUrl.current = null;
  }

  useEffect(() => {
    let alive = true;
    let loading = false;
    pendingUrl.current = null;
    resumeTime.current = null;
    setUrl("");
    setError("");
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const result = await client.storage.from("media").createSignedUrl(path, 60);
        if (result.error || !result.data?.signedUrl) throw new Error("This attachment is unavailable.");
        if (!alive) return;
        setError("");
        pendingUrl.current = result.data.signedUrl;
        if (!video.current || video.current.paused) applyPendingUrl();
      } catch {
        if (alive) {
          pendingUrl.current = null;
          resumeTime.current = null;
          setUrl("");
          setError("This attachment is unavailable.");
        }
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = setInterval(() => void load(), 45000);
    return () => { alive = false; clearInterval(timer); };
  }, [client, path]);

  return <div className="wc64-media">
    {url && (kind === "image" ? (
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open full photo"><img src={url} alt="Shared photo" /></a>
    ) : (
      <video
        ref={video}
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label="Shared video"
        onPause={applyPendingUrl}
        onEnded={applyPendingUrl}
        onError={applyPendingUrl}
        onLoadedMetadata={(event) => {
          const time = resumeTime.current;
          resumeTime.current = null;
          if (time !== null) {
            const element = event.currentTarget;
            element.currentTime = Math.min(time, element.duration || time);
          }
        }}
      />
    ))}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function MediaPreview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return <div className="wc64-preview">{url && (mediaMime(file).startsWith("image/") ? <img src={url} alt="Photo ready to send" /> : <video src={url} controls playsInline preload="metadata" aria-label="Video ready to send" />)}</div>;
}