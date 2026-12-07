import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { belongsToBackgroundOwner } from "./chat-backgrounds";
import { GROUP_PICTURE_BUCKET, groupPermissions, isStoredObjectPath, type GroupRole } from "./group-pictures";
import type { SupabaseClient } from "@supabase/supabase-js";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}

type Room = { id: string; kind: string; member_ids: string[] };
const chatInput = z.object({ chatId: z.string().uuid() });

async function inboxRooms(userClient: SupabaseClient): Promise<Room[]> {
  const inbox = await userClient.rpc("wc6_inbox");
  if (inbox.error) throw new Error("Could not verify this conversation.");
  return (inbox.data ?? []) as Room[];
}

/** Membership and group type come from the signed-in user's own inbox, so database policies decide them. */
async function requireGroup(userClient: SupabaseClient, chatId: string) {
  const room = (await inboxRooms(userClient)).find((candidate) => candidate.id === chatId);
  if (!room) throw new Error("This conversation is not available.");
  if (room.kind !== "group") throw new Error("Only group chats have a group picture.");
  return room;
}

async function accessFor(db: SupabaseClient, chatId: string, userId: string) {
  const [chat, role, settings] = await Promise.all([
    db.from("wc3_chats").select("creator_id").eq("id", chatId).maybeSingle(),
    db.from("wc_group_roles").select("role").eq("chat_id", chatId).eq("user_id", userId).maybeSingle(),
    db.from("wc_group_settings").select("members_can_change_picture").eq("chat_id", chatId).maybeSingle(),
  ]);
  if (chat.error || role.error || settings.error || !chat.data) throw new Error("Could not load group permissions.");
  // The group's creator is recorded on the chat itself; moderators are granted by the creator.
  const creatorId = chat.data.creator_id as string;
  const current: GroupRole = creatorId === userId ? "owner" : role.data?.role === "moderator" ? "moderator" : "member";
  const membersCanChangePicture = settings.data ? Boolean(settings.data.members_can_change_picture) : true;
  return { role: current, creatorId, membersCanChangePicture, ...groupPermissions(current, membersCanChangePicture) };
}

async function removeObject(db: SupabaseClient, path: string | null | undefined) {
  if (path && isStoredObjectPath(path)) await db.storage.from(GROUP_PICTURE_BUCKET).remove([path]);
}

export const getGroupPictures = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ chatIds: z.array(z.string().uuid()).max(50) }).parse(input))
  .handler(async ({ data, context }) => {
    const mine = new Set((await inboxRooms(context.supabase as unknown as SupabaseClient)).filter((room) => room.kind === "group").map((room) => room.id));
    const wanted = [...new Set(data.chatIds)].filter((id) => mine.has(id));
    const pictures: Record<string, string> = {};
    if (!wanted.length) return { pictures };
    const db = await admin();
    const rows = await db.from("wc_group_pictures").select("chat_id,photo_path").in("chat_id", wanted);
    if (rows.error) throw new Error("Could not load group pictures.");
    await Promise.all((rows.data ?? []).map(async (row: { chat_id: string; photo_path: string }) => {
      if (!isStoredObjectPath(row.photo_path)) return;
      const signed = await db.storage.from(GROUP_PICTURE_BUCKET).createSignedUrl(row.photo_path, 3600);
      if (!signed.error && signed.data?.signedUrl) pictures[row.chat_id] = signed.data.signedUrl;
    }));
    return { pictures };
  });

export const getGroupAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.parse(input))
  .handler(async ({ data, context }) => {
    const room = await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
    const db = await admin();
    const { creatorId, ...access } = await accessFor(db, data.chatId, context.userId);
    let members: { id: string; username: string; role: GroupRole }[] = [];
    if (access.canManageRoles) {
      const [profiles, roles] = await Promise.all([
        db.from("profiles").select("id,username").in("id", room.member_ids),
        db.from("wc_group_roles").select("user_id,role").eq("chat_id", data.chatId),
      ]);
      if (profiles.error || roles.error) throw new Error("Could not load group members.");
      const byUser = new Map((roles.data ?? []).map((row: { user_id: string; role: GroupRole }) => [row.user_id, row.role]));
      members = (profiles.data ?? []).map((person: { id: string; username: string }) => ({
        id: person.id,
        username: person.username,
        role: person.id === creatorId ? "owner" : byUser.get(person.id) === "moderator" ? "moderator" : "member",
      }));
    }
    return { ...access, members };
  });

export const setGroupPicture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.extend({ photoPath: z.string().max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    if (!belongsToBackgroundOwner(data.photoPath, context.userId)) throw new Error("This picture does not belong to your account.");
    const db = await admin();
    try {
      await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
      const access = await accessFor(db, data.chatId, context.userId);
      if (!access.canChangePicture) throw new Error("You do not have permission to change this group's picture.");
      const profile = await db.from("profiles").select("suspended").eq("id", context.userId).single();
      if (profile.error || !profile.data || profile.data.suspended) throw new Error("An active profile is required.");
      const { readBackgroundForReview } = await import("./chat-background-review.server");
      const media = await readBackgroundForReview(db, data.photoPath, GROUP_PICTURE_BUCKET);
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(
        media.length > 1 ? "Group profile animation. Review every frame." : "Group profile picture.",
        media,
        { requireMediaReview: true, workersImageReview: true },
      );
      if (verdict.needsReview) throw new Error(`Safety review could not be completed. The group picture was not changed. Please try again. Reason: ${verdict.reason || "unknown"}`);
      if (!verdict.allowed) throw new Error(blockedMessage(verdict));
      const previous = await db.from("wc_group_pictures").select("photo_path").eq("chat_id", data.chatId).maybeSingle();
      const saved = await db.from("wc_group_pictures").upsert(
        { chat_id: data.chatId, photo_path: data.photoPath, updated_by: context.userId, updated_at: new Date().toISOString() },
        { onConflict: "chat_id" },
      );
      if (saved.error) throw new Error("Could not save the group picture.");
      const old = previous.data?.photo_path as string | undefined;
      if (old && old !== data.photoPath) await removeObject(db, old).catch(() => undefined);
      return { ok: true };
    } catch (error) {
      // Rejected or unreviewable media must not stay in storage.
      await removeObject(db, data.photoPath).catch(() => undefined);
      throw error;
    }
  });

export const clearGroupPicture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
    const db = await admin();
    const access = await accessFor(db, data.chatId, context.userId);
    if (!access.canChangePicture) throw new Error("You do not have permission to change this group's picture.");
    const row = await db.from("wc_group_pictures").select("photo_path").eq("chat_id", data.chatId).maybeSingle();
    if (row.error) throw new Error("Could not remove the group picture.");
    const removed = await db.from("wc_group_pictures").delete().eq("chat_id", data.chatId);
    if (removed.error) throw new Error("Could not remove the group picture.");
    await removeObject(db, row.data?.photo_path as string | undefined).catch(() => undefined);
    return { ok: true };
  });

export const setGroupModerator = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.extend({ userId: z.string().uuid(), moderator: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const room = await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
    const db = await admin();
    const access = await accessFor(db, data.chatId, context.userId);
    if (!access.canManageRoles) throw new Error("Only the group's creator can manage moderators.");
    if (!room.member_ids.includes(data.userId)) throw new Error("That person is not in this group.");
    if (data.userId === context.userId) throw new Error("You already control this group.");
    if (data.userId === access.creatorId) throw new Error("The group's creator cannot be changed.");
    const result = data.moderator
      ? await db.from("wc_group_roles").upsert({ chat_id: data.chatId, user_id: data.userId, role: "moderator", granted_by: context.userId }, { onConflict: "chat_id,user_id" })
      : await db.from("wc_group_roles").delete().eq("chat_id", data.chatId).eq("user_id", data.userId).eq("role", "moderator");
    if (result.error) throw new Error("Could not update this role.");
    return { ok: true };
  });

export const setGroupPermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => chatInput.extend({ membersCanChangePicture: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireGroup(context.supabase as unknown as SupabaseClient, data.chatId);
    const db = await admin();
    const access = await accessFor(db, data.chatId, context.userId);
    if (!access.canManageRoles) throw new Error("Only the group's creator can change group permissions.");
    const saved = await db.from("wc_group_settings").upsert(
      { chat_id: data.chatId, members_can_change_picture: data.membersCanChangePicture, updated_at: new Date().toISOString() },
      { onConflict: "chat_id" },
    );
    if (saved.error) throw new Error("Could not save group permissions.");
    return { ok: true };
  });
