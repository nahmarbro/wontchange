import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { chromium, webkit } from "playwright";

const { API_URL, DB_URL } = process.env;
const publicKey = process.env.ANON_KEY ?? process.env.PUBLISHABLE_KEY;
const serviceKey = process.env.SERVICE_ROLE_KEY ?? process.env.SECRET_KEY;
const base = "http://127.0.0.1:4173";
const localHosts = ["127.0.0.1","localhost","[::1]"];
for (const url of [API_URL, DB_URL, base]) {
  assert.ok(url && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname), "Local test services only");
}
assert.ok(publicKey && serviceKey);
const sql = postgres(DB_URL, { max: 1 });
const admin = createClient(API_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const email = "browser-" + randomUUID() + "@example.com";
const password = randomUUID();
let user;
try {
  // Extend only the disposable smoke schema for actual app read paths.
  await sql.unsafe(`
    alter table public.profiles add column username text unique, add column display_name text not null default '', add column avatar_url text, add column verified boolean not null default false, add column music_path text, add column music_title text not null default '', add column music_status text not null default 'none', add column created_at timestamptz not null default now();
    alter table public.posts add column created_at timestamptz not null default now();
    create table public.user_roles (user_id uuid, role text);
    alter table public.user_roles enable row level security;
    alter table public.profiles enable row level security;
    create policy fixture_profile_read on public.profiles for select to anon, authenticated using (not suspended);
    grant select on public.profiles to anon, authenticated, service_role;
    grant select on public.posts, public.user_roles to service_role;
    notify pgrst, 'reload schema';
  `);
  const result = await admin.auth.admin.createUser({email, password, email_confirm:true});
  if(result.error) throw result.error;
  user = result.data.user;
  await sql`insert into public.profiles (id, username, display_name) values (${user.id}, 'browserfixture', 'Browser Fixture')`;
  await sql`insert into public.posts (user_id,kind,caption,hashtags,status) values (${user.id},'post','Synthetic browser post',array['fixture'],'published')`;
  await sql`notify pgrst, 'reload schema'`;
  for (const [engine, name, viewport] of [[chromium,"desktop Chromium",{width:1280,height:800}],[webkit,"mobile WebKit",{width:390,height:844}]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({viewport});
      const page = await context.newPage();
      const diagnostics = [];
      page.on("pageerror", err => diagnostics.push("pageerror: " + err.message.slice(0,300)));
      page.on("requestfailed", req => {const u = new URL(req.url()); if(localHosts.includes(u.hostname)) diagnostics.push("request failed: " + u.pathname + " " + req.failure()?.errorText);});
      page.on("response", res => {const u = new URL(res.url()); if(localHosts.includes(u.hostname) && res.status() >= 400) diagnostics.push("HTTP " + res.status() + " " + u.pathname);});
      try {
      // Block all remote requests; this test must never access production.
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        return ["127.0.0.1","localhost","[::1]"].includes(url.hostname) ? route.continue() : route.abort();
      });
      const response = await page.goto(base + "/auth");
      assert.equal(response?.status(), 200);
      await page.getByRole("heading", {name:"SIGN IN.",exact:true}).waitFor();
      // Wait for React to hydrate: switch modes using a real React event before filling.
      await page.getByRole("button",{name:"NEW HERE? CREATE AN ACCOUNT",exact:true}).click();
      await page.getByRole("heading",{name:"JOIN.",exact:true}).waitFor();
      await page.getByRole("button",{name:"ALREADY HAVE AN ACCOUNT? SIGN IN",exact:true}).click();
      await page.getByRole("heading",{name:"SIGN IN.",exact:true}).waitFor();
      await page.getByLabel("Email",{exact:true}).fill(email);
      await page.getByLabel("Password",{exact:true}).fill(password);
      const tokenResponse = page.waitForResponse(res => new URL(res.url()).pathname.endsWith("/auth/v1/token") && res.request().method() === "POST", {timeout:30000});
      await page.getByRole("button",{name:"SIGN IN",exact:true}).click();
      assert.equal((await tokenResponse).status(),200,"Browser authentication endpoint must succeed");
      await page.getByRole("button",{name:"SIGN OUT",exact:true}).waitFor({timeout:30000});
      await page.getByRole("navigation").getByRole("link",{name:"FEED",exact:true}).click();
      await page.waitForURL(base + "/");
      await page.getByRole("heading",{name:"THE FEED.",exact:true}).waitFor();
      await page.getByText("Synthetic browser post",{exact:true}).first().waitFor();
      console.log("PASS " + name + " browser sign-in and feed");
      // Navigate within the already hydrated app instead of restarting hydration.
      await page.getByRole("navigation").getByRole("link",{name:"EXPLORE",exact:true}).click();
      await page.waitForURL("**/explore");
      await page.getByRole("heading",{name:"EXPLORE.",exact:true}).waitFor();
      await page.getByLabel("Search hashtags or people").fill("@browserfixture");
      await page.getByRole("heading",{name:"PEOPLE",exact:true}).waitFor();
      await page.locator('a[href="/u/browserfixture"]').filter({hasText:"@browserfixture"}).first().waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " Explore horizontal overflow");
      console.log("PASS " + name + " signed-in UI, feed, Explore and people search");
      } catch (error) {
        console.error(name + " failed at " + new URL(page.url()).pathname, diagnostics.slice(-25));
        console.error("Visible headings:", await page.getByRole("heading").allTextContents());
        throw error;
      }
    } finally { await browser.close(); }
  }
} finally {
  if (user) {
    await sql`delete from public.posts where user_id=${user.id}`;
    await admin.auth.admin.deleteUser(user.id);
  }
  await sql.end();
}
