import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { belongsToBackgroundOwner, CHAT_BACKGROUND_BUCKET } from "./chat-backgrounds";
import type { SupabaseClient } from "@supabase/supabase-js";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}

const chatInput = z.object({ chatId: z.string().uuid() });
const setInput = chatInput.extend({ photoPath: z.string().max(120) });

/** Membership comes from the signed-in user's own inbox, so database policies decide it. */
async function requireMember(userClient: SupabaseClient, chatId: string) {
  const inbox = await userClient.rpc("wc6_inbox");
  if (inbox.error) throw new Error("Could not verify this conversation.");
  if (!((inbox.data ?? []) as { id: string }[]).some((room) => room.id === chatId)) {
    throw new Error("This conversation is not available.");
  }
}

async function removeObject(db: SupabaseClient, path: string | null | undefined, userId: string) {
  if (!path || !belongsToBackgroundOwner(path, userId)) return;
  await db.storage.from(CHAT_BACKGROUND_BUCKET).remove([path]);
}

export const getChatBackground = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const row = await db.from("wc_chat_backgrounds").select("photo_path")
      .eq("user_id", context.userId).eq("chat_id", data.chatId).maybeSingle();
    if (row.error) throw new Error("Could not load your background.");
    const path = row.data?.photo_path as string | undefined;
    if (!path || !belongsToBackgroundOwner(path, context.userId)) return { url: null as string | null };
    const signed = await db.storage.from(CHAT_BACKGROUND_BUCKET).createSignedUrl(path, 3600);
    return { url: signed.error ? null : (signed.data?.signedUrl ?? null) };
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
      await requireMember(context.supabase as unknown as SupabaseClient, data.chatId);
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
        throw new Error(`Safety review could not be completed. Your background was not changed. Please try again. Reason: ${verdict.reason || "unknown"}`);
      }
      if (!verdict.allowed) throw new Error(blockedMessage(verdict));
      const previous = await db.from("wc_chat_backgrounds").select("photo_path")
        .eq("user_id", context.userId).eq("chat_id", data.chatId).maybeSingle();
      const saved = await db.from("wc_chat_backgrounds").upsert(
        { user_id: context.userId, chat_id: data.chatId, photo_path: data.photoPath, updated_at: new Date().toISOString() },
        { onConflict: "user_id,chat_id" },
      );
      if (saved.error) throw new Error("Could not save your background.");
      const old = previous.data?.photo_path as string | undefined;
      if (old && old !== data.photoPath) await removeObject(db, old, context.userId).catch(() => undefined);
      return { ok: true };
    } catch (error) {
      // Rejected or unreviewable media must not stay in storage.
      await removeObject(db, data.photoPath, context.userId).catch(() => undefined);
      throw error;
    }
  });

export const clearChatBackground = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const row = await db.from("wc_chat_backgrounds").select("photo_path")
      .eq("user_id", context.userId).eq("chat_id", data.chatId).maybeSingle();
    if (row.error) throw new Error("Could not reset your background.");
    const removed = await db.from("wc_chat_backgrounds").delete()
      .eq("user_id", context.userId).eq("chat_id", data.chatId);
    if (removed.error) throw new Error("Could not reset your background.");
    await removeObject(db, row.data?.photo_path as string | undefined, context.userId).catch(() => undefined);
    return { ok: true };
  });
