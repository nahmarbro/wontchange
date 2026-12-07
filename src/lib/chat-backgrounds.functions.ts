import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { belongsToBackgroundOwner, CHAT_BACKGROUND_BUCKET } from "./chat-backgrounds";
import { isStoredObjectPath } from "./group-pictures";
import { accessFor, inboxRooms } from "./chat-access.server";
import type { SupabaseClient } from "@supabase/supabase-js";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}

const chatInput = z.object({ chatId: z.string().uuid() });
const setInput = chatInput.extend({ photoPath: z.string().max(120) });

/**
 * A chat has one shared background that every member sees. Membership comes from the signed-in user's own inbox,
 * so database policies decide it. Both people in a direct chat may change it; in a group the creator and moderators
 * always may, and members only while the creator allows them to change the group's look.
 */
async function roomAccess(userClient: SupabaseClient, db: SupabaseClient, chatId: string, userId: string) {
  const room = (await inboxRooms(userClient)).find((candidate) => candidate.id === chatId);
  if (!room) throw new Error("This conversation is not available.");
  const canChange = room.kind === "group" ? (await accessFor(db, chatId, userId)).canChangePicture : true;
  return { room, canChange };
}

const NOT_ALLOWED = "You do not have permission to change this chat's background.";

async function removeStored(db: SupabaseClient, path: string | null | undefined) {
  if (path && isStoredObjectPath(path)) await db.storage.from(CHAT_BACKGROUND_BUCKET).remove([path]);
}

export const getChatBackground = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { canChange } = await roomAccess(context.supabase as unknown as SupabaseClient, db, data.chatId, context.userId);
    const row = await db.from("wc_chat_backgrounds").select("photo_path").eq("chat_id", data.chatId).maybeSingle();
    if (row.error) throw new Error("Could not load the background.");
    const path = row.data?.photo_path as string | undefined;
    if (!path || !isStoredObjectPath(path)) return { url: null as string | null, canChange };
    const signed = await db.storage.from(CHAT_BACKGROUND_BUCKET).createSignedUrl(path, 3600);
    return { url: signed.error ? null : (signed.data?.signedUrl ?? null), canChange };
  });

export const setChatBackground = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => setInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!belongsToBackgroundOwner(data.photoPath, context.userId)) {
      throw new Error("This picture does not belong to your account.");
    }
    const db = await admin();
    try {
      const { canChange } = await roomAccess(context.supabase as unknown as SupabaseClient, db, data.chatId, context.userId);
      if (!canChange) throw new Error(NOT_ALLOWED);
      const profile = await db.from("profiles").select("suspended").eq("id", context.userId).single();
      if (profile.error || !profile.data || profile.data.suspended) throw new Error("An active profile is required.");
      const { readBackgroundForReview } = await import("./chat-background-review.server");
      const media = await readBackgroundForReview(db, data.photoPath);
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(
        media.length > 1 ? "Chat background animation. Review every frame." : "Chat background picture.",
        media,
        { requireMediaReview: true, workersImageReview: true },
      );
      if (verdict.needsReview) {
        throw new Error(`Safety review could not be completed. The background was not changed. Please try again. Reason: ${verdict.reason || "unknown"}`);
      }
      if (!verdict.allowed) throw new Error(blockedMessage(verdict));
      const previous = await db.from("wc_chat_backgrounds").select("photo_path").eq("chat_id", data.chatId).maybeSingle();
      const saved = await db.from("wc_chat_backgrounds").upsert(
        { chat_id: data.chatId, user_id: context.userId, photo_path: data.photoPath, updated_at: new Date().toISOString() },
        { onConflict: "chat_id" },
      );
      if (saved.error) throw new Error("Could not save the background.");
      const old = previous.data?.photo_path as string | undefined;
      if (old && old !== data.photoPath) await removeStored(db, old).catch(() => undefined);
      return { ok: true };
    } catch (error) {
      // Rejected or unreviewable media must not stay in storage.
      await removeStored(db, data.photoPath).catch(() => undefined);
      throw error;
    }
  });

export const clearChatBackground = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { canChange } = await roomAccess(context.supabase as unknown as SupabaseClient, db, data.chatId, context.userId);
    if (!canChange) throw new Error(NOT_ALLOWED);
    const row = await db.from("wc_chat_backgrounds").select("photo_path").eq("chat_id", data.chatId).maybeSingle();
    if (row.error) throw new Error("Could not reset the background.");
    const removed = await db.from("wc_chat_backgrounds").delete().eq("chat_id", data.chatId);
    if (removed.error) throw new Error("Could not reset the background.");
    await removeStored(db, row.data?.photo_path as string | undefined).catch(() => undefined);
    return { ok: true };
  });
