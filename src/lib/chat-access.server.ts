import type { SupabaseClient } from "@supabase/supabase-js";
import { groupPermissions, type GroupRole } from "./group-pictures";

export type Room = { id: string; kind: string; member_ids: string[] };

export async function inboxRooms(userClient: SupabaseClient): Promise<Room[]> {
  const inbox = await userClient.rpc("wc6_inbox");
  if (inbox.error) throw new Error("Could not verify this conversation.");
  return (inbox.data ?? []) as Room[];
}

export async function accessFor(db: SupabaseClient, chatId: string, userId: string) {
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

