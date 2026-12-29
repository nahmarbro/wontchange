import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Everywhere a member's own files are kept, always in a folder named after them. */
const BUCKETS = ["avatars", "media", "note-photos", "chat-backgrounds", "group-pictures", "soundboard", "track-covers", "wc3-music"];

/** Every file in a folder and the folders inside it. */
export async function filesIn(db: SupabaseClient, bucket: string, folder: string): Promise<string[]> {
  const files: string[] = [], inside: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await db.storage.from(bucket).list(folder, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw error;
    // Folders come back without an id.
    for (const item of data ?? []) (item.id ? files : inside).push(`${folder}/${item.name}`);
    if ((data ?? []).length < 100) break;
  }
  for (const next of inside) files.push(...(await filesIn(db, bucket, next)));
  return files;
}
async function clear(db: SupabaseClient, bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await db.storage.from(bucket).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  if (bucket === "media") await (await import("./videos.server")).forgetVideos(paths);
}

/** Voice messages are filed by chat, so they have to be looked up before the account is gone. */
async function voiceMessages(db: SupabaseClient, userId: string) {
  const paths: string[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("wc3_messages").select("voice_path").eq("sender_id", userId).not("voice_path", "is", null).order("id").range(from, from + 499);
    if (error) throw error;
    paths.push(...(data ?? []).map((m) => m.voice_path as string));
    if ((data ?? []).length < 500) return paths;
  }
}

export async function eraseAccount(db: SupabaseClient, userId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const again = { ok: false as const, message: "Your account couldn't be deleted. Try again, or email wewontchange@yahoo.com and we'll do it." };
  const boss = await db.rpc("wc70_is_owner", { p_user: userId });
  if (boss.error) return again;
  // The app would be left with nobody running it.
  if (boss.data === true) return { ok: false, message: "This account runs the app. Hand that over to somebody else first." };
  let voices: string[];
  try { voices = await voiceMessages(db, userId); } catch { return again; }
  // The database takes their messages, songs and posts along with the account (wc3_before_account_delete).
  // That same check refuses when a deletion that isn't from staff is waiting in the log, so this is only logged afterwards.
  const gone = await db.auth.admin.deleteUser(userId);
  if (gone.error) { console.error("[WONTCHANGE] deleteMyAccount", gone.error.message); return again; }

  // They're gone either way now. A file that wouldn't go is logged as failed, so it can be finished by hand.
  const swept = await Promise.allSettled([clear(db, "wc3-voice", voices), ...BUCKETS.map(async (bucket) => clear(db, bucket, await filesIn(db, bucket, userId)))]);
  const left = swept.filter((s) => s.status === "rejected");
  if (left.length) console.error("[WONTCHANGE] deleteMyAccount files left", left.length);
  await db.from("wc3_deletion_jobs").insert({ actor_id: userId, target_id: userId, state: left.length ? "failed" : "complete" }).then(() => undefined, () => undefined);
  return { ok: true };
}

/** Deletes the account of whoever is asking, right away. It can only ever be their own. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ confirm: z.literal("DELETE") }).parse(d))
  .handler(async ({ context }) => eraseAccount((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient, context.userId));
