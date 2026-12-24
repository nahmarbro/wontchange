// WONTCHANGE v3 moderation handler, ported from the kit's moderation-server.mjs
// to this app's createServerFn infrastructure. The role-checked RPCs run as the
// signed-in staff member (context.supabase); the auth deletion runs as admin.
// Admin keys live only in server env, never in the browser bundle.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const input = z.object({
  action: z.enum(["delete_post", "delete_account"]),
  targetId: z.string().min(1).max(200),
  reason: z.string().max(500),
  confirmation: z.string(),
});

export type ModerationResult = { deleted: boolean; warning?: string; error?: string };

/** Remove a deleted account's uploaded music and voice audio via the admin client. */
async function removeKitAudio(adminClient: any, userId: string) {
  const removeFolder = async (bucket: string, prefix: string) => {
    let offset = 0;
    const paths: string[] = [];
    for (;;) {
      const { data, error } = await adminClient.storage.from(bucket).list(prefix, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      for (const object of data ?? []) if (object.id) paths.push(`${prefix}/${object.name}`);
      if ((data ?? []).length < 100) break;
      offset += 100;
    }
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await adminClient.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw error;
    }
  };
  await removeFolder("wc3-music", userId);
  await removeFolder("track-covers", userId);
  let offset = 0;
  for (;;) {
    const { data, error } = await adminClient.from("wc3_members").select("chat_id").eq("user_id", userId).order("chat_id").range(offset, offset + 99);
    if (error) throw error;
    for (const row of data ?? []) await removeFolder("wc3-voice", `${row.chat_id}/${userId}`);
    if ((data ?? []).length < 100) break;
    offset += 100;
  }
  let start = 0;
  for (;;) {
    const { data, error } = await adminClient.from("wc3_messages").select("voice_path").eq("sender_id", userId).not("voice_path", "is", null).order("id").range(start, start + 99);
    if (error) throw error;
    const paths = (data ?? []).map((x: any) => x.voice_path).filter(Boolean);
    if (paths.length) { const { error: e } = await adminClient.storage.from("wc3-voice").remove(paths); if (e) throw e; }
    if ((data ?? []).length < 100) break;
    start += 100;
  }
}

export const wc3Moderate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data, context }): Promise<ModerationResult> => {
    const { action, targetId, reason, confirmation } = data;
    if (!reason.trim() || confirmation !== "DELETE") {
      return { deleted: false, error: "Choose a target, add a reason, and type DELETE" };
    }
    const caller = context.supabase as any; // user-scoped: RPC runs as the signed-in staff member

    if (action === "delete_post") {
      const { error } = await caller.rpc("wc3_delete_post", { p_id: targetId, p_reason: reason.trim() });
      if (error) return { deleted: false, error: error.message };
      return { deleted: true };
    }

    // delete_account
    if (!UUID.test(targetId)) return { deleted: false, error: "Invalid account ID" };
    const db = await admin();
    const { data: job, error } = await caller.rpc("wc3_request_account_delete", { p_target: targetId, p_reason: reason.trim() });
    if (error) return { deleted: false, error: error.message };

    const mark = async (state: string) => {
      const { error: e } = await (db as any).from("wc3_deletion_jobs").update({ state }).eq("id", job);
      if (e) throw new Error("Deletion status could not be saved");
    };
    try {
      // Recheck staff privileges immediately before destructive work.
      const { data: role, error: recheck } = await caller.rpc("wc3_role");
      if (recheck || !["owner", "moderator"].includes(role)) throw new Error("Staff access changed");
      await removeKitAudio(db, targetId);
      const { error: deletionError } = await db.auth.admin.deleteUser(targetId);
      if (deletionError) throw deletionError;
      try { await mark("complete"); }
      catch { return { deleted: true, warning: "Account deleted; deletion job status needs attention" }; }
      return { deleted: true };
    } catch (e) {
      try { await mark("failed"); } catch { /* an owner can inspect the job */ }
      return { deleted: false, error: "Deletion did not finish. Check the job and existing account file cleanup before retrying." };
    }
  });
