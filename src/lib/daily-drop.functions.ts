import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { belongsToBackgroundOwner } from "./chat-backgrounds";
import { dropFor, type DropToday } from "./daily-drop";
import { GROUP_PICTURE_BUCKET, isStoredObjectPath } from "./group-pictures";
import { blockedMessage } from "./moderation";
import { rpc } from "./realtime.server";

const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
const erase = async (path: string | null) => { if (path && isStoredObjectPath(path)) await (await admin()).storage.from(GROUP_PICTURE_BUCKET).remove([path]).catch(() => undefined); };
const OOPS = "That didn't work. Try again.";

export const getDrop = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const today = await rpc<DropToday>("wc98_today", { p_user: context.userId }, "Couldn't load today's drop.");
    if (!today.drops?.length) return today;
    const signed = await (await admin()).storage.from(GROUP_PICTURE_BUCKET).createSignedUrls(today.drops.map((d) => d.photo), 3600);
    const urls = new Map((signed.data ?? []).flatMap((s) => (s.path && s.signedUrl && !s.error ? [[s.path, s.signedUrl] as const] : [])));
    return { ...today, drops: today.drops.flatMap((d) => { const photo = urls.get(d.photo); return photo ? [{ ...d, photo }] : []; }) };
  });

export const postDrop = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), photo: z.string().max(120) }).parse(d))
  .handler(async ({ data, context }) => {
    const me = context.userId;
    if (!belongsToBackgroundOwner(data.photo, me)) throw new Error("This picture does not belong to your account.");
    // A picture already in use must never be deleted by a failed attempt here.
    for (const fn of ["wc72_path_used", "wc91_photo_used", "wc98_used"]) if ((await rpc(fn, { p_path: data.photo }, OOPS)) !== false) throw new Error("Upload the picture again.");
    try {
      await rpc("wc98_drop", { p_user: me, p_day: data.day, p_path: null }, OOPS);
      const media = await (await import("./chat-background-review.server")).readBackgroundForReview(await admin(), data.photo, GROUP_PICTURE_BUCKET);
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(`A photo for today's theme: ${dropFor(data.day)}`, media, { requireMediaReview: true, workersImageReview: true });
      if (verdict.needsReview) throw new Error("We couldn't safety-check that right now. Please try again.");
      if (!verdict.allowed) throw new Error(blockedMessage(verdict));
      await rpc("wc98_drop", { p_user: me, p_day: data.day, p_path: data.photo }, OOPS);
    } catch (error) { await erase(data.photo); throw error; }
    return { ok: true as const };
  });

export const removeDrop = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => { await erase(await rpc<string | null>("wc98_remove", { p_user: context.userId, p_id: data.id }, OOPS)); return { ok: true as const }; });
