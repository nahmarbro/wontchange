// Supabase Edge Function: sends Web Push notifications. Deployed with verify_jwt = false because the caller is
// the database (a trigger), which authenticates with a shared secret kept in Supabase Vault.
// GET  ?key=1  -> { publicKey }  (public by design; the browser needs it to subscribe)
// POST         -> sends a push to `recipients` (requires the x-push-secret header)
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function loadConfig(db: ReturnType<typeof admin>) {
  const read = async () => {
    const { data, error } = await db.rpc("wc65_push_config");
    if (error) throw new Error("config unavailable");
    return data as { secret: string | null; vapid_public: string | null; vapid_private: string | null };
  };
  let cfg = await read();
  if (!cfg.vapid_public || !cfg.vapid_private) {
    const keys = webpush.generateVAPIDKeys();
    const { error } = await db.rpc("wc65_push_store_vapid", { p_public: keys.publicKey, p_private: keys.privateKey });
    if (error) throw new Error("could not store keys");
    cfg = await read();
  }
  return cfg;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  try {
    const db = admin();
    const cfg = await loadConfig(db);
    if (req.method === "GET") return json({ publicKey: cfg.vapid_public });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const given = req.headers.get("x-push-secret") ?? "";
    if (!cfg.secret || !given || !sameSecret(given, cfg.secret)) return json({ error: "Unauthorized" }, 401);

    const body = await req.json();
    const recipients = Array.isArray(body.recipients) ? body.recipients.filter((r: unknown) => typeof r === "string" && uuid.test(r)).slice(0, 200) : [];
    if (!recipients.length) return json({ sent: 0 });
    const url = text(body.url, 200);
    const payload = JSON.stringify({
      title: text(body.title, 80) || "WONTCHANGE",
      body: text(body.body, 140),
      url: url.startsWith("/") && !url.startsWith("//") ? url : "/",
      tag: text(body.tag, 80) || undefined,
      urgent: body.urgent === true,
    });
    // A ringing call is useless a minute later, so it asks to be delivered right away or not at all.
    const TTL = Number.isInteger(body.ttl) ? Math.min(3600, Math.max(0, body.ttl)) : 3600;

    const { data: subs, error } = await db.from("wc65_push_subscriptions").select("id,endpoint,p256dh,auth").in("user_id", recipients).limit(1000);
    if (error) return json({ error: "Could not load devices" }, 500);
    webpush.setVapidDetails("https://ozkmtafvxpzgdwrmhyrc.supabase.co", cfg.vapid_public!, cfg.vapid_private!);

    const gone: string[] = [];
    let sent = 0;
    await Promise.allSettled((subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL, urgency: body.urgent === true ? "high" : "normal" });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(s.id);
      }
    }));
    if (gone.length) await db.from("wc65_push_subscriptions").delete().in("id", gone);
    return json({ sent, removed: gone.length });
  } catch {
    return json({ error: "Something went wrong" }, 500);
  }
});
