import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { belongsToBackgroundOwner } from "./chat-backgrounds";
import { GROUP_PICTURE_BUCKET, isStoredObjectPath } from "./group-pictures";
import { accessFor, inboxRooms } from "./chat-access.server";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Sticker = { id: string; name: string; url: string; canRemove: boolean };

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
const message = (error: { code?: string; message: string }, fallback: string) => (error.code === "P0001" ? error.message : fallback);

/** Membership comes from the signed-in user's own inbox, so database policies decide it. */
async function requireGroup(client: SupabaseClient, chatId: string) {
  if (!(await inboxRooms(client)).some((room) => room.id === chatId && room.kind === "group")) throw new Error("This group is not available.");
}

export const getStickers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ chatId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<Sticker[]> => {
    await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
    const db = await admin();
    const rows = await db.from("wc69_stickers").select("id,name,photo_path,created_by").eq("chat_id", data.chatId).order("created_at").limit(12);
    if (rows.error) throw new Error("Couldn't load custom reactions.");
    const list = (rows.data ?? []) as { id: string; name: string; photo_path: string; created_by: string | null }[];
    if (!list.length) return [];
    const [signed, access] = await Promise.all([
      db.storage.from(GROUP_PICTURE_BUCKET).createSignedUrls(list.map((s) => s.photo_path), 3600),
      accessFor(db, data.chatId, context.userId),
    ]);
    const urls = new Map((signed.data ?? []).flatMap((s) => (s.path && s.signedUrl && !s.error ? [[s.path, s.signedUrl] as const] : [])));
    return list.flatMap((s) => {
      const url = urls.get(s.photo_path);
      return url ? [{ id: s.id, name: s.name, url, canRemove: s.created_by === context.userId || access.role !== "member" }] : [];
    });
  });

export const addSticker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ chatId: z.string().uuid(), name: z.string().trim().min(1).max(20), photoPath: z.string().max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    if (!belongsToBackgroundOwner(data.photoPath, context.userId)) throw new Error("This picture does not belong to your account.");
    const db = await admin();
    // A file already in use (a group picture or another reaction) must never be deleted by a failed attempt here.
    const [picture, sticker] = await Promise.all([
      db.from("wc_group_pictures").select("chat_id").eq("photo_path", data.photoPath).limit(1),
      db.from("wc69_stickers").select("id").eq("photo_path", data.photoPath).limit(1),
    ]);
    if (picture.error || sticker.error || picture.data?.length || sticker.data?.length) throw new Error("Upload the picture again.");
    try {
      await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
      const { readBackgroundForReview } = await import("./chat-background-review.server");
      const media = await readBackgroundForReview(db, data.photoPath, GROUP_PICTURE_BUCKET);
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(`Group chat reaction picture named: ${data.name}`, media, { requireMediaReview: true, workersImageReview: true });
      if (verdict.needsReview) throw new Error("We couldn't safety-check that right now. Please try again.");
      if (!verdict.allowed) throw new Error(blockedMessage(verdict));
      const saved = await db.rpc("wc69_add_sticker", { p_user: context.userId, p_chat: data.chatId, p_name: data.name, p_path: data.photoPath });
      if (saved.error) throw new Error(message(saved.error, "Couldn't add that. Try again."));
      return { ok: true as const };
    } catch (error) {
      // Rejected or unreviewable pictures must not stay in storage.
      if (isStoredObjectPath(data.photoPath)) await db.storage.from(GROUP_PICTURE_BUCKET).remove([data.photoPath]).catch(() => undefined);
      throw error;
    }
  });

export const removeSticker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const gone = await db.rpc("wc69_remove_sticker", { p_user: context.userId, p_id: data.id });
    if (gone.error) throw new Error(message(gone.error, "Couldn't remove that. Try again."));
    if (typeof gone.data === "string" && isStoredObjectPath(gone.data)) await db.storage.from(GROUP_PICTURE_BUCKET).remove([gone.data]).catch(() => undefined);
    return { ok: true as const };
  });
