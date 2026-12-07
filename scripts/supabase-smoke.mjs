import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const { API_URL, DB_URL } = process.env;
const publicKey = process.env.ANON_KEY ?? process.env.PUBLISHABLE_KEY;
const serviceKey = process.env.SERVICE_ROLE_KEY ?? process.env.SECRET_KEY;
assert.ok(API_URL && DB_URL && publicKey && serviceKey, "Start the local Supabase stack first.");

for (const connection of [API_URL, DB_URL]) {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(connection).hostname), "Smoke tests require a local stack.");
}
const sql = postgres(DB_URL, { max: 1 });
const options = { auth: { persistSession: false, autoRefreshToken: false } };

function checked(result, step) {
  if (result.error) throw new Error(`${step}: ${result.error.message}`);
  return result.data;
}

try {
  await sql.unsafe(await readFile(new URL("./supabase-smoke.schema.sql", import.meta.url), "utf8"));
  await sql.unsafe(await readFile(new URL("../src/lib/notes-storage.sql", import.meta.url), "utf8"));
  // Rehearse the exact transactional release bundle on the disposable stack.
  await sql.unsafe(await readFile(new URL("./pr30-release.sql", import.meta.url), "utf8"));
  console.log("PASS transactional PR 30 migration applied to disposable database");
  // Refresh API metadata immediately after creating the test tables.
  await sql`notify pgrst, 'reload schema'`;
  const admin = createClient(API_URL, serviceKey, options);
  const anonymous = createClient(API_URL, publicKey, options);
  const password = randomUUID();
  async function member(label) {
    const email = `wontchange-${label}-${randomUUID()}@example.com`;
    const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true }), "create test account");
    const client = createClient(API_URL, publicKey, options);
    checked(await client.auth.signInWithPassword({ email, password }), "sign in test account");
    return { id: user.id, client };
  }
  const [owner, other] = await Promise.all([member("owner"), member("other")]);
  await sql`insert into public.profiles (id) values (${owner.id}), (${other.id})`;

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGioAAAAASUVORK5CYII=", "base64");
  const photoPath = `${owner.id}/${randomUUID()}.png`;
  checked(await owner.client.storage.from("note-photos").upload(photoPath, png, { contentType: "image/png" }), "upload a private note photo");
  assert.ok((await other.client.storage.from("note-photos").download(photoPath)).error);
  assert.ok((await anonymous.storage.from("note-photos").download(photoPath)).error);
  assert.ok((await owner.client.storage.from("note-photos").update(photoPath, png, { contentType: "image/png" })).error);
  assert.ok((await other.client.storage.from("note-photos").upload(`${owner.id}/${randomUUID()}.png`, png, { contentType: "image/png" })).error);
  const signed = checked(await admin.storage.from("note-photos").createSignedUrl(photoPath, 30), "sign the private photo");
  const image = await fetch(signed.signedUrl);
  assert.equal(image.status, 200);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  console.log("PASS two accounts sign in and private Storage enforces upload ownership and signed delivery");

  await sql`insert into public.wc_inbox_notes (user_id, body, audience, photo_path)
    values (${owner.id}, 'Test note', 'self', ${photoPath})`;
  assert.equal(checked(await owner.client.from("wc_inbox_notes").select("body"), "read own note").length, 1);
  assert.equal(checked(await other.client.from("wc_inbox_notes").select("body"), "check hidden note").length, 0);
  assert.ok((await owner.client.from("wc_inbox_notes").update({ body: "Unreviewed" }).eq("user_id", owner.id)).error);

  const postId = randomUUID();
  await sql`insert into public.posts (id, user_id, kind, media_type, media_path, status)
    values (${postId}, ${other.id}, 'post', 'image', 'synthetic.jpg', 'published')`;
  const collection = checked(await owner.client.from("wc_photo_collections").insert({ name: "Smoke test" }).select("id").single(), "create collection");
  checked(await owner.client.from("wc_photo_collection_items").insert({ collection_id: collection.id, post_id: postId }), "save a photo");
  assert.equal(checked(await other.client.from("wc_photo_collections").select("id"), "check private collection").length, 0);
  await sql`insert into public.fixture_blocks values (${other.id}, ${owner.id})`;
  assert.equal(checked(await owner.client.from("wc_photo_collection_items").select("post_id"), "check blocked photo").length, 0);
  console.log("PASS authenticated PostgREST enforces Notes and collections privacy");
} finally {
  await sql.end();
}
