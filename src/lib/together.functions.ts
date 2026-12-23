import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { belongsToBackgroundOwner } from "./chat-backgrounds";
import { GROUP_PICTURE_BUCKET, isStoredObjectPath } from "./group-pictures";
import { NEWER } from "./together";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
async function rpc(fn: string, args: Record<string, unknown>, fallback: string) {
  const r = await (await admin()).rpc(fn, args);
  // P0001 is a message written for people in together.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? (r.error.message === "NEWER" ? NEWER : r.error.message) : fallback);
  return r.data as unknown;
}
const erase = async (path: unknown) => { if (typeof path === "string" && isStoredObjectPath(path)) await (await admin()).storage.from(GROUP_PICTURE_BUCKET).remove([path]).catch(() => undefined); };

/** Swaps every stored picture path for a link that lasts an hour. */
async function withLinks(value: unknown) {
  const spots: { photo: string | null }[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") { if (typeof (v as { photo?: unknown }).photo === "string") spots.push(v as { photo: string }); Object.values(v).forEach(walk); }
  };
  walk(value);
  if (spots.length) {
    const signed = await (await admin()).storage.from(GROUP_PICTURE_BUCKET).createSignedUrls(spots.map((s) => s.photo!), 3600);
    const urls = new Map((signed.data ?? []).flatMap((s) => (s.path && s.signedUrl && !s.error ? [[s.path, s.signedUrl] as const] : [])));
    for (const s of spots) s.photo = urls.get(s.photo!) ?? null;
  }
  return value;
}

const READS = { plans: ["wc72_plan_list"], capsules: ["wc72_capsule_list"], mail: ["wc72_letter_list"], chains: ["wc72_chain_list"], blind: ["wc72_blind_list"], guestbook: ["wc72_guestbook_list", "p_owner"], doodle: ["wc72_doodle", "p_chat"] } as const;
/** One reader for everything here. The database decides what this person may see. */
export const readTogether = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ what: z.enum(["plans", "capsules", "mail", "chains", "blind", "guestbook", "doodle"]), id: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const [fn, arg] = READS[data.what];
    if (arg && !data.id) throw new Error("Something went wrong. Try again.");
    return { json: JSON.stringify((await withLinks(await rpc(fn, { p_user: context.userId, ...(arg ? { [arg]: data.id } : {}) }, "Couldn't load this. Try again."))) ?? null) };
  });

const id = z.string().uuid(), photo = z.string().max(120), when = z.string().datetime({ offset: true });
const saves = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("plan"), body: z.string().trim().min(1).max(60), at: when, isPublic: z.boolean() }),
  z.object({ kind: z.literal("guestbook"), owner: id, body: z.string().trim().min(1).max(200) }),
  z.object({ kind: z.literal("letter"), to: id, body: z.string().trim().min(1).max(2000) }),
  z.object({ kind: z.literal("capsule"), body: z.string().trim().min(1).max(1000), at: when, photo: photo.nullable() }),
  z.object({ kind: z.literal("blind"), body: z.string().trim().min(1).max(280), photo: photo.nullable() }),
  z.object({ kind: z.literal("chain"), body: z.string().trim().min(1).max(60), caption: z.string().trim().max(120), photo }),
  z.object({ kind: z.literal("link"), chain: id, caption: z.string().trim().max(120), photo }),
  z.object({ kind: z.literal("doodle"), chat: id, base: z.number().int().min(0), photo }),
]);
export type Save = z.infer<typeof saves>;

export const saveTogether = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saves.parse(d))
  .handler(async ({ data, context }) => {
    const me = context.userId, path = "photo" in data ? data.photo : null, db = await admin();
    if (path) {
      if (!belongsToBackgroundOwner(path, me)) throw new Error("This picture does not belong to your account.");
      // A picture already in use must never be deleted by a failed attempt here.
      if ((await rpc("wc72_path_used", { p_path: path }, "Upload the picture again.")) !== false) throw new Error("Upload the picture again.");
    }
    try {
      const words = [data.kind === "doodle" ? "A drawing on a group chat's doodle board" : "", "body" in data ? data.body : "", "caption" in data ? data.caption : ""].filter(Boolean).join("\n") || "A photo in a photo chain";
      const { moderate } = await import("./moderation.server");
      const media = path ? await (await import("./chat-background-review.server")).readBackgroundForReview(db, path, GROUP_PICTURE_BUCKET) : null;
      const verdict = media ? await moderate(words, media, { requireMediaReview: true, workersImageReview: true }) : await moderate(words);
      if (media && verdict.needsReview) throw new Error("We couldn't safety-check that right now. Please try again.");
      if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
      const oops = "Couldn't save that. Try again.";
      switch (data.kind) {
        case "plan": await rpc("wc72_plan_add", { p_user: me, p_title: data.body, p_at: data.at, p_public: data.isPublic }, oops); break;
        case "guestbook": await rpc("wc72_guestbook_add", { p_user: me, p_owner: data.owner, p_body: data.body }, oops); break;
        case "letter": return { ok: true as const, arrives: String(await rpc("wc72_letter_add", { p_user: me, p_to: data.to, p_body: data.body }, oops)) };
        case "capsule": await rpc("wc72_capsule_add", { p_user: me, p_body: data.body, p_path: path, p_at: data.at }, oops); break;
        case "blind": await rpc("wc72_blind_add", { p_user: me, p_body: data.body, p_path: path }, oops); break;
        case "chain": await rpc("wc72_chain_add", { p_user: me, p_chain: null, p_topic: data.body, p_path: path, p_caption: data.caption }, oops); break;
        case "link": await rpc("wc72_chain_add", { p_user: me, p_chain: data.chain, p_topic: null, p_path: path, p_caption: data.caption }, oops); break;
        case "doodle": await erase(await rpc("wc72_doodle_save", { p_user: me, p_chat: data.chat, p_base: data.base, p_path: path }, oops)); break;
      }
      return { ok: true as const, arrives: null };
    } catch (error) {
      await erase(path);
      throw error;
    }
  });

export const doTogether = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.discriminatedUnion("act", [
    z.object({ act: z.literal("join"), id, on: z.boolean() }),
    z.object({ act: z.literal("read"), id }),
    z.object({ act: z.literal("vote"), id, up: z.boolean() }),
    z.object({ act: z.literal("remove"), id, kind: z.enum(["plan", "guestbook", "letter", "capsule", "blind", "link"]) }),
    z.object({ act: z.literal("report"), id, kind: z.enum(["guestbook", "letter", "capsule", "blind", "link", "doodle"]), reason: z.string().trim().min(1).max(100) }),
    z.object({ act: z.literal("clear"), id, base: z.number().int().min(0) }),
  ]).parse(d))
  .handler(async ({ data, context }) => {
    const me = context.userId, oops = "That didn't work. Try again.";
    if (data.act === "join") await rpc("wc72_plan_join", { p_user: me, p_id: data.id, p_on: data.on }, oops);
    if (data.act === "read") await rpc("wc72_letter_read", { p_user: me, p_id: data.id }, oops);
    if (data.act === "vote") await rpc("wc72_blind_vote", { p_user: me, p_id: data.id, p_up: data.up }, oops);
    if (data.act === "remove") await erase(await rpc("wc72_remove", { p_user: me, p_kind: data.kind, p_id: data.id }, oops));
    if (data.act === "report") await rpc("wc72_report", { p_user: me, p_kind: data.kind, p_id: data.id, p_reason: data.reason }, oops);
    if (data.act === "clear") {
      const { accessFor } = await import("./chat-access.server");
      if ((await accessFor(await admin(), data.id, me)).role === "member") throw new Error("Only the group's creator and moderators can clear the board.");
      await erase(await rpc("wc72_doodle_save", { p_user: me, p_chat: data.id, p_base: data.base, p_path: null }, oops));
    }
    return { ok: true as const };
  });
