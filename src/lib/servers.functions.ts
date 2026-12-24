import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { belongsToBackgroundOwner } from "./chat-backgrounds";
import { GROUP_PICTURE_BUCKET, isStoredObjectPath } from "./group-pictures";
import type { ServerMessage } from "./servers";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
async function rpc<T>(fn: string, args: Record<string, unknown>, fallback = "That didn't work. Try again."): Promise<T> {
  const r = await (await admin()).rpc(fn, args);
  // P0001 is a message written for people in servers.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}
const erase = async (path: string | null) => { if (path && isStoredObjectPath(path)) await (await admin()).storage.from(GROUP_PICTURE_BUCKET).remove([path]).catch(() => undefined); };
const id = z.string().uuid();

/** The newest messages, or the ones before a time, with photo links that last an hour. */
export const readServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ channel: id, before: z.string().datetime({ offset: true }).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const all = await rpc<ServerMessage[]>("wc91_read", { p_user: context.userId, p_channel: data.channel, p_before: data.before ?? null }, "Couldn't load this channel. Try again.");
    const paths = all.flatMap((m) => m.photo ?? []);
    if (paths.length) {
      const signed = await (await admin()).storage.from(GROUP_PICTURE_BUCKET).createSignedUrls(paths, 3600);
      const urls = new Map((signed.data ?? []).flatMap((s) => (s.path && s.signedUrl && !s.error ? [[s.path, s.signedUrl] as const] : [])));
      for (const m of all) if (m.photo) m.photo = urls.get(m.photo) ?? null;
    }
    return all;
  });

export const sayInServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ channel: id, body: z.string().trim().max(1000), photo: z.string().max(120).nullable(), reply: id.nullable() }).refine((v) => v.body || v.photo, "Write something first.").parse(d))
  .handler(async ({ data, context }) => {
    const me = context.userId, db = await admin();
    if (data.photo) {
      if (!belongsToBackgroundOwner(data.photo, me)) throw new Error("This picture does not belong to your account.");
      // A picture already in use must never be deleted by a failed attempt here.
      if ((await rpc("wc72_path_used", { p_path: data.photo })) !== false || (await rpc("wc91_photo_used", { p_path: data.photo })) !== false) throw new Error("Upload the picture again.");
    }
    try {
      await rpc("wc91_may_say", { p_user: me, p_channel: data.channel });
      const { moderate } = await import("./moderation.server");
      const media = data.photo ? await (await import("./chat-background-review.server")).readBackgroundForReview(db, data.photo, GROUP_PICTURE_BUCKET) : null;
      const verdict = media ? await moderate(data.body || "A photo in a public server", media, { requireMediaReview: true, workersImageReview: true }) : await moderate(data.body, [], { liveChat: true });
      if (media && verdict.needsReview) throw new Error("We couldn't safety-check that right now. Please try again.");
      if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
      return { id: await rpc<string>("wc91_say", { p_user: me, p_channel: data.channel, p_body: data.body, p_path: data.photo, p_reply: data.reply }, "Couldn't send that. Try again.") };
    } catch (error) {
      await erase(data.photo);
      throw error;
    }
  });

export const removeServerMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(async ({ data, context }) => { await erase(await rpc<string | null>("wc91_remove", { p_user: context.userId, p_message: data.id })); return { ok: true as const }; });

const words = { name: z.string().trim().min(2).max(30), about: z.string().trim().max(160), rules: z.string().trim().max(600), color: z.string().regex(/^#[0-9a-f]{6}$/) };
async function check(text: string) {
  const { moderate } = await import("./moderation.server");
  const verdict = await moderate(text);
  if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
}
/** Makes a server for staff, asks for one for everybody else, or changes one you run. */
export const saveServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: id.optional(), ...words }).parse(d))
  .handler(async ({ data, context }) => {
    await check(`${data.name}\n${data.about}\n${data.rules}`);
    const args = { p_user: context.userId, p_name: data.name, p_about: data.about, p_rules: data.rules, p_color: data.color };
    if (data.id) { await rpc("wc91_edit", { ...args, p_server: data.id }); return { slug: null }; }
    return { slug: await rpc<string | null>("wc91_make", args) };
  });

export const addServerChannel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ server: id, name: z.string().regex(/^[a-z0-9-]{2,20}$/, "Use 2 to 20 letters or numbers."), kind: z.enum(["talk", "photos"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await check(data.name.replaceAll("-", " "));
    await rpc("wc91_channel", { p_user: context.userId, p_server: data.server, p_name: data.name, p_kind: data.kind });
    return { ok: true as const };
  });
