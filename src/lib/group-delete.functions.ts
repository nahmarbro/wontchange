import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BUCKETS = new Set(["wc3-voice", "media", "chat-backgrounds", "group-pictures"]);

/** The database checks that you run this group, and deletes it. Then its pictures and voice notes are deleted too. */
export const deleteGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ chatId: z.string().uuid(), title: z.string().max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await (context.supabase as unknown as SupabaseClient).rpc("wc95_delete_group", { p_chat: data.chatId, p_title: data.title });
    if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Couldn't delete the group. Try again.");
    const files = new Map<string, string[]>();
    for (const f of (r.data ?? []) as { bucket: string; path: string }[]) if (BUCKETS.has(f.bucket)) files.set(f.bucket, [...(files.get(f.bucket) ?? []), f.path]);
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      for (const [bucket, paths] of files) for (let i = 0; i < paths.length; i += 100) await supabaseAdmin.storage.from(bucket).remove(paths.slice(i, i + 100));
    } catch (e) {
      // The chat is already gone and nobody can open these, so this isn't worth an error.
      console.error("[WONTCHANGE] group files not deleted", e instanceof Error ? e.message : e);
    }
    return { ok: true as const };
  });
