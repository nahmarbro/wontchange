import React, { useEffect, useState } from "react";
import type { Client } from "./wontchange-all-in-one";

export const CHAT_MEDIA_LIMIT = 50 * 1024 * 1024;
export const CHAT_MEDIA_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};
function mediaMime(file: Pick<File, "type"> & { name?: string }) {
  if (file.type && file.type !== "application/octet-stream") return file.type;
  const ext = file.name?.split(".").pop()?.toLowerCase();
  return Object.keys(CHAT_MEDIA_TYPES).find(m => CHAT_MEDIA_TYPES[m] === ext || (ext === "jpeg" && m === "image/jpeg")) ?? "";
}
export function validateChatMedia(file: Pick<File, "size" | "type"> & { name?: string }) {
  const mime = mediaMime(file);
  if (["image/heic", "image/heif"].includes(mime)) throw new Error("This photo is in HEIC format. Export a JPEG copy from Photos and try again.");
  if (!CHAT_MEDIA_TYPES[mime]) throw new Error("Choose a JPG, PNG, WebP, GIF, MP4, WebM or MOV file.");
  if (file.size <= 0 || file.size > CHAT_MEDIA_LIMIT) throw new Error("Photos and videos must be non-empty and no larger than 50 MB.");
  return mime.startsWith("image/") ? "image" : "video";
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
  useEffect(() => {
    let alive = true;
    setUrl("");
    setError("");
    const load = async () => {
      try {
        const result = await client.storage.from("media").createSignedUrl(path, 60);
        if (result.error || !result.data?.signedUrl) throw new Error("This attachment is unavailable.");
        if (alive) { setUrl(result.data.signedUrl); setError(""); }
      } catch { if (alive) { setUrl(""); setError("This attachment is unavailable."); } }
    };
    void load();
    const timer = setInterval(() => void load(), 45000);
    return () => { alive = false; clearInterval(timer); };
  }, [client, path]);
  return <div className="wc64-media">
    {url && (kind === "image" ? <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open full photo"><img src={url} alt="Shared photo" /></a> : <video src={url} controls playsInline preload="metadata" aria-label="Shared video" />)}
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