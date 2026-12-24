import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type Slot = "avatar" | "background";
/**
 * A profile picture nobody has checked yet. It waits as an open row in moderation_flags, with the file's path as the
 * excerpt, so it needs no table of its own. The profile keeps its old picture until a mod says yes.
 */
export const HELD = "held picture:";

/** Drops pictures that were waiting in this spot, so an old one can't be approved over a newer choice. */
export async function dropHeld(userId: string, slot: Slot) {
  const { error } = await supabaseAdmin.from("moderation_flags").update({ resolved: true }).eq("user_id", userId).eq("source", HELD + slot).eq("resolved", false);
  if (error) throw new Error("Couldn't save your picture. Please try again.");
}

export async function holdPicture(userId: string, slot: Slot, path: string) {
  await dropHeld(userId, slot);
  const { error } = await supabaseAdmin.from("moderation_flags").insert({
    user_id: userId, source: HELD + slot, severity: "low", categories: [], reason: `New ${slot === "avatar" ? "profile picture" : "background"} waiting for a look`, excerpt: path,
  });
  if (error) throw new Error("Couldn't save your picture. Please try again.");
}

export async function heldPictures() {
  const { data } = await supabaseAdmin.from("moderation_flags").select("id, user_id, source, excerpt, created_at").like("source", `${HELD}%`).eq("resolved", false).order("created_at").limit(50);
  const rows = (data ?? []).filter((r) => !!r.user_id), ids = [...new Set(rows.map((r) => r.user_id as string))];
  const { data: people } = ids.length ? await supabaseAdmin.from("profiles").select("id, username").in("id", ids) : { data: [] };
  return rows.map((r) => ({
    id: r.id, user_id: r.user_id as string, slot: (r.source === `${HELD}background` ? "background" : "avatar") as Slot, created_at: r.created_at,
    username: people?.find((p) => p.id === r.user_id)?.username ?? null, url: supabaseAdmin.storage.from("avatars").getPublicUrl(r.excerpt).data.publicUrl,
  }));
}

/** Closing the row first means two mods, or a newer upload, can't both win. */
export async function answerHeld(id: string, yes: boolean) {
  const { data: row, error } = await supabaseAdmin.from("moderation_flags").update({ resolved: true }).eq("id", id).like("source", `${HELD}%`).eq("resolved", false).select("user_id, source, excerpt").maybeSingle();
  if (error) throw new Error("That didn't go through. Try again.");
  if (!row) throw new Error("That picture was already handled, or they picked a new one.");
  if (!yes) return;
  const slot = row.source.slice(HELD.length) as Slot;
  // The path has to be in that person's own folder.
  if ((slot !== "avatar" && slot !== "background") || !row.user_id || !row.excerpt.startsWith(`${row.user_id}/`) || row.excerpt.split("/").some((part) => part === "." || part === "..")) throw new Error("Invalid file.");
  const saved = await supabaseAdmin.from("profiles").update(slot === "avatar" ? { avatar_url: row.excerpt } : { background_path: row.excerpt }).eq("id", row.user_id);
  if (saved.error) {
    await supabaseAdmin.from("moderation_flags").update({ resolved: false }).eq("id", id);
    throw new Error("That didn't go through. Try again.");
  }
}
