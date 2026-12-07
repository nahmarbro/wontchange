// Personal chat backgrounds: private to the user who chose them.
export const CHAT_BACKGROUND_BUCKET = "chat-backgrounds";
export const CHAT_BACKGROUND_MAX_BYTES = 2 * 1024 * 1024;
export const CHAT_BACKGROUND_ACCEPT = "image/jpeg,image/png,image/gif";

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" };
const OBJECT_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|gif)$/;

export function chatBackgroundPath(userId: string, mime: string, id: string = crypto.randomUUID()) {
  const extension = EXTENSIONS[mime];
  if (!extension) throw new Error("Choose a JPG, PNG or GIF.");
  return `${userId}/${id}.${extension}`;
}

/** A background object may only live in its owner's own folder. */
export function belongsToBackgroundOwner(path: string, userId: string) {
  return OBJECT_PATH.test(path) && path.startsWith(`${userId}/`) && userId.length === 36;
}

/** Returns a user-facing problem, or null when the file may be uploaded for review. */
export function checkBackgroundFile(file: { type: string; size: number }): string | null {
  if (!EXTENSIONS[file.type]) return "Choose a JPG, PNG or GIF.";
  if (file.size < 1) return "This file is empty.";
  if (file.size > CHAT_BACKGROUND_MAX_BYTES) return "Choose a picture under 2 MB.";
  return null;
}
