import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_BACKGROUND_BUCKET, CHAT_BACKGROUND_MAX_BYTES } from "./chat-backgrounds";
import { isStaticNotePhoto } from "./notes-photo";

function dataUrl(bytes: Uint8Array, mime: string) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Turns an uploaded background into still images for moderation. Static pictures
 * must be real JPG/PNG files; every frame of a GIF is reviewed (same limits as Notes).
 */
export async function readBackgroundForReview(db: SupabaseClient, path: string, bucket: string = CHAT_BACKGROUND_BUCKET) {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data || data.size > CHAT_BACKGROUND_MAX_BYTES) throw new Error("Could not read this picture.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (data.type === "image/gif" && path.endsWith(".gif")) {
    const { gifReviewFrames } = await import("./notes-gif.server");
    let frames: Uint8Array[];
    try {
      frames = gifReviewFrames(bytes);
    } catch {
      throw new Error("Choose a GIF with up to 16 frames, at most 512 pixels per side and under 2 MB.");
    }
    return frames.map((frame) => ({ kind: "image" as const, url: dataUrl(frame, "image/png") }));
  }
  if (!isStaticNotePhoto(bytes, data.type, CHAT_BACKGROUND_MAX_BYTES)) {
    throw new Error("Choose a still JPG or PNG, or a supported GIF under 2 MB.");
  }
  return [{ kind: "image" as const, url: dataUrl(bytes, data.type) }];
}
