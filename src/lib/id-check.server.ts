import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ID_STATES, TRIES_A_DAY, whyNot, yearsOld, type IdState } from "./id-check";

const db = supabaseAdmin as unknown as SupabaseClient;
type Row = { session: string | null; passed: boolean; tries: number; tried_on: string };
type Dob = { day: number | null; month: number | null; year: number | null };
type Session = { id: string; status: "requires_input" | "processing" | "verified" | "canceled"; url: string | null; client_reference_id?: string | null; last_error?: { code?: string | null } | null; verified_outputs?: { dob?: Dob | null } | null };

/**
 * A key of its own, limited to Identity in Stripe: Verification Sessions (write), Identity Verification Results (read)
 * and Recent Detailed Verification Results (read). Stripe won't show a birth date to an ordinary secret key.
 */
export async function identityKey(): Promise<string | null> {
  let key = process.env.STRIPE_IDENTITY_KEY;
  if (!key) {
    try {
      const specifier = "cloudflare:" + "workers";
      const { env } = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> };
      if (typeof env?.STRIPE_IDENTITY_KEY === "string") key = env.STRIPE_IDENTITY_KEY;
    } catch { /* Not running on Cloudflare (tests, local node). */ }
  }
  return /^rk_(test|live)_\w+$/.test(key?.trim() ?? "") ? key!.trim() : null;
}

async function stripe(key: string, path: string, form?: URLSearchParams): Promise<Session> {
  const r = await fetch(`https://api.stripe.com/v1/identity/verification_sessions${path}`, {
    method: form ? "POST" : "GET", headers: { authorization: `Bearer ${key}` }, ...(form ? { body: form } : {}),
  });
  const reply = (await r.json().catch(() => ({}))) as Session & { error?: { type?: string; code?: string } };
  if (!r.ok) {
    console.error("[id] Stripe refused", r.status, reply.error?.type, reply.error?.code);
    throw new Error("The ID check had a problem. Try again in a minute.");
  }
  return reply;
}

async function rowOf(userId: string): Promise<Row | null> {
  const { data, error } = await db.from("wc103_ids").select("session, passed, tries, tried_on").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("The ID check had a problem. Try again in a minute.");
  return data as Row | null;
}
const save = async (userId: string, values: Partial<Row>) => {
  const { error } = await db.from("wc103_ids").upsert({ user_id: userId, updated_at: new Date().toISOString(), ...values }, { onConflict: "user_id" });
  if (error) throw new Error("The ID check had a problem. Try again in a minute.");
};

/** Reads a session Stripe finished, keeps only yes or no, and asks Stripe to erase the rest. */
async function settle(key: string, userId: string, id: string): Promise<IdState> {
  const s = await stripe(key, `/${id}?expand[]=verified_outputs.dob`);
  if (s.client_reference_id !== userId) return { step: "ask" };
  if (s.status === "processing") return { step: "checking" };
  if (s.last_error?.code === "under_supported_age") return under(key, userId, id);
  if (s.status !== "verified") return { step: "ask", ...(whyNot(s.last_error?.code) ? { why: whyNot(s.last_error?.code) } : {}) };
  const dob = s.verified_outputs?.dob;
  if (!dob?.day || !dob.month || !dob.year) return { step: "ask", why: "Stripe couldn't read the birth date on that ID. Try another one." };
  if (yearsOld({ day: dob.day, month: dob.month, year: dob.year }) < 18) return under(key, userId, id);
  await save(userId, { passed: true, session: null });
  await erase(key, id);
  return { step: "passed" };
}
async function under(key: string, userId: string, id: string): Promise<IdState> {
  // Same as saying so on the birth date screen: the account is paused, and staff can undo it.
  const said = await db.from("wc100_ages").upsert({ user_id: userId, adult: false, answered_at: new Date().toISOString() }, { onConflict: "user_id" });
  const paused = said.error ? said : await db.from("profiles").update({ suspended: true }).eq("id", userId);
  if (paused.error) throw new Error("The ID check had a problem. Try again in a minute.");
  await save(userId, { session: null, passed: false });
  await erase(key, id);
  return { step: "under" };
}
/** Stripe keeps it until it's erased. Failing here doesn't undo the result. */
const erase = (key: string, id: string) => stripe(key, `/${id}/redact`, new URLSearchParams()).then(() => undefined, () => { console.error("[id] Could not erase a finished check"); });

export async function idState(userId: string, state: string | null): Promise<IdState> {
  const place = state ? ID_STATES[state] : undefined, key = place ? await identityKey() : null;
  if (!place || !key) return { step: "off" };
  const row = await rowOf(userId);
  if (row?.passed) return { step: "passed" };
  return { ...(row?.session ? await settle(key, userId, row.session) : { step: "ask" as const }), place };
}

export async function startId(userId: string, state: string | null, origin: string): Promise<{ url: string | null }> {
  const now = await idState(userId, state);
  if (now.step !== "ask") return { url: null };
  const key = (await identityKey())!, row = await rowOf(userId), today = new Date().toISOString().slice(0, 10);
  if (row?.session) {
    // The same check can be tried again, and Stripe gives it a fresh link.
    const open = await stripe(key, `/${row.session}`);
    if (open.status === "requires_input" && open.url) return { url: open.url };
  }
  const tries = row?.tried_on === today ? row.tries : 0;
  if (tries >= TRIES_A_DAY) throw new Error("That's all the tries for today. Try again tomorrow, or email wewontchange@yahoo.com.");
  await save(userId, { tries: tries + 1, tried_on: today });
  const made = await stripe(key, "", new URLSearchParams({
    type: "document", client_reference_id: userId, return_url: `${origin}/`,
    "options[document][require_matching_selfie]": "true", "options[document][require_live_capture]": "true",
  }));
  if (!made.url) throw new Error("The ID check had a problem. Try again in a minute.");
  await save(userId, { session: made.id });
  return { url: made.url };
}
