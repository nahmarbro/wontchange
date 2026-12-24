-- Backstage: a log of what staff do, who's handling what, the daily spotlight, and mod of the week.
-- Runs after servers.sql and circle.sql. Only staff can read any of it, except the spotlight and who has the crown.

create table if not exists public.wc92_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(action) between 2 and 40),
  about_id uuid references public.profiles(id) on delete set null,
  detail text not null default '' check (char_length(detail) <= 200),
  source uuid unique,                                  -- the older audit row it came from, so none is copied twice
  created_at timestamptz not null default now()
);
create index if not exists wc92_log_time on public.wc92_log (created_at desc);
create index if not exists wc92_log_actor on public.wc92_log (actor_id, created_at desc);
create index if not exists wc92_log_about on public.wc92_log (about_id);
create table if not exists public.wc92_claims (
  kind text not null check (kind in ('post', 'flag', 'report', 'song', 'server')),
  item_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (kind, item_id)
);
create index if not exists wc92_claims_user on public.wc92_claims (user_id);
create table if not exists public.wc92_spotlight (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  by_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  ended boolean not null default false
);
create index if not exists wc92_spotlight_time on public.wc92_spotlight (created_at desc);
create index if not exists wc92_spotlight_post on public.wc92_spotlight (post_id);
create index if not exists wc92_spotlight_by on public.wc92_spotlight (by_id);
do $$ declare t text; begin
  foreach t in array array['wc92_log', 'wc92_claims', 'wc92_spotlight'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

alter table public.wc61_notifications drop constraint if exists wc61_notifications_kind_check;
alter table public.wc61_notifications add constraint wc61_notifications_kind_check check (kind in ('comment', 'follow', 'like', 'message', 'group_invite', 'live', 'plan', 'guestbook', 'letter', 'capsule', 'chain', 'invite', 'circle_ask', 'circle_yes', 'joined', 'spotlight'));

-- 5 the owner, 4 co-owners, 3 mods, 0 everybody else. Pausing somebody or changing their role needs a higher number than theirs.
create or replace function public.wc92_rank(p_user uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.wc82_is_top(p_user) then 5
    when public.wc70_is_owner(p_user) or exists (select 1 from public.user_roles where user_id = p_user and role::text = 'admin') then 4
    when public.is_staff(p_user) then 3 else 0 end;
$$;
create or replace function public.wc92_may_act(p_actor uuid, p_target uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc92_rank(p_actor) > public.wc92_rank(p_target);
$$;

-- Writing the log must never stop the thing being logged.
create or replace function public.wc92_add(p_actor uuid, p_action text, p_about uuid, p_detail text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.wc92_log (actor_id, action, about_id, detail) values (p_actor, p_action, p_about, left(btrim(coalesce(p_detail, '')), 200));
exception when others then null;
end $$;

-- What the Safety Center just did. Works out who it was about, and lets go of the claim.
create or replace function public.wc92_did(p_actor uuid, p_action text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid := p_id; words text := '';
begin
  if p_action in ('approve_post', 'remove_post') then select user_id, caption into who, words from public.posts where id = p_id;
  elsif p_action = 'resolve_flag' then select user_id, reason into who, words from public.moderation_flags where id = p_id;
  elsif p_action = 'resolve_report' then select coalesce(r.profile_id, p.user_id), r.reason into who, words from public.reports r left join public.posts p on p.id = r.post_id where r.id = p_id;
  elsif p_action in ('approve_song', 'reject_song') then select music_title into words from public.profiles where id = p_id; end if;
  perform public.wc92_add(p_actor, p_action, who, words);
  delete from public.wc92_claims where item_id = p_id and kind = case p_action when 'approve_post' then 'post' when 'remove_post' then 'post' when 'resolve_flag' then 'flag' when 'resolve_report' then 'report' when 'approve_song' then 'song' when 'reject_song' then 'song' end;
end $$;

-- The older audit list (deleted posts and accounts) flows into this one.
create or replace function public.wc92_from_audit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    insert into public.wc92_log (actor_id, action, about_id, detail, source, created_at)
      select (select id from public.profiles where id = new.actor_id), left(new.action, 40), (select id from public.profiles where id::text = new.target_id), left(new.reason, 200), new.id, new.created_at on conflict do nothing;
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists wc92_from_audit on public.wc3_audit;
create trigger wc92_from_audit after insert on public.wc3_audit for each row execute function public.wc92_from_audit();
insert into public.wc92_log (actor_id, action, about_id, detail, source, created_at)
  select (select id from public.profiles where id = a.actor_id), left(a.action, 40), (select id from public.profiles where id::text = a.target_id), left(a.reason, 200), a.id, a.created_at from public.wc3_audit a on conflict do nothing;

-- Servers. Everything here is done by somebody signed in, so auth.uid() is who did it.
create or replace function public.wc92_server_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); place text;
begin
  if me is null then return null; end if;
  if tg_table_name = 'wc91_servers' then
    if tg_op = 'DELETE' then
      if old.status = 'asked' and old.creator_id is distinct from me then perform public.wc92_add(me, 'server_no', old.creator_id, old.name); end if;
      delete from public.wc92_claims where kind = 'server' and item_id = old.id;
    elsif old.status = 'asked' and new.status = 'open' then
      perform public.wc92_add(me, 'server_open', new.creator_id, new.name);
      delete from public.wc92_claims where kind = 'server' and item_id = new.id;
    elsif old.status = 'open' and new.status = 'closed' then perform public.wc92_add(me, 'server_close', new.creator_id, new.name); end if;
    return null;
  end if;
  select name into place from public.wc91_servers where id = coalesce(new.server_id, old.server_id);
  if place is null then return null; end if;
  if tg_table_name = 'wc91_bans' then
    if tg_op = 'DELETE' then perform public.wc92_add(me, 'server_unban', old.user_id, place); return null; end if;
    -- A ban kicks them first. That's one thing, not two.
    delete from public.wc92_log where actor_id = me and action = 'server_kick' and about_id = new.user_id and created_at = now();
    perform public.wc92_add(me, 'server_ban', new.user_id, place);
  elsif tg_op = 'DELETE' then
    if old.user_id <> me then perform public.wc92_add(me, 'server_kick', old.user_id, place); end if;
  elsif new.muted_until is not null and new.muted_until is distinct from old.muted_until then perform public.wc92_add(me, 'server_mute', new.user_id, place); end if;
  return null;
end $$;
drop trigger if exists wc92_server_log on public.wc91_servers;
create trigger wc92_server_log after update of status or delete on public.wc91_servers for each row execute function public.wc92_server_log();
drop trigger if exists wc92_server_log on public.wc91_bans;
create trigger wc92_server_log after insert or delete on public.wc91_bans for each row execute function public.wc92_server_log();
drop trigger if exists wc92_server_log on public.wc91_members;
create trigger wc92_server_log after update of muted_until or delete on public.wc91_members for each row execute function public.wc92_server_log();

-- Same as in servers.sql, plus the log line.
create or replace function public.wc91_remove(p_user uuid, p_message uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.wc91_messages; sid uuid; mine int; path text;
begin
  perform public.wc67_assert_user(p_user);
  select * into g from public.wc91_messages where id = p_message and not removed for update;
  if not found then return null; end if;
  select server_id into sid from public.wc91_channels where id = g.channel_id;
  mine := public.wc91_rank(p_user, sid);
  if g.user_id <> p_user and not (mine >= 2 and mine > public.wc91_rank(g.user_id, sid)) then raise exception 'You can''t remove that'; end if;
  path := g.photo_path;
  -- Somebody taking down their own is really gone. A mod taking one down keeps the words, so staff can look at a report.
  if g.user_id = p_user then delete from public.wc91_messages where id = g.id;
  else
    update public.wc91_messages set removed = true, photo_path = null, body = case when btrim(body) = '' then '(photo)' else body end where id = g.id;
    perform public.wc92_add(p_user, 'server_remove', g.user_id, g.body);
  end if;
  return path;
end $$;

-- Same as in live.sql, plus the log line when staff end somebody else's.
create or replace function public.wc70_end(p_user uuid, p_live uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.wc70_lives;
begin
  update public.wc70_lives set ended_at = now(), end_reason = case when host_id = p_user then 'host' else 'staff' end
    where id = p_live and ended_at is null and (host_id = p_user or public.is_staff(p_user)) returning * into l;
  if l.id is null then
    if not exists (select 1 from public.wc70_lives where id = p_live and ended_at is not null) then raise exception 'Only the host can end this'; end if;
  elsif l.host_id <> p_user then perform public.wc92_add(p_user, 'end_live', l.host_id, l.title); end if;
end $$;

-- Two hours, then somebody else can have it.
create or replace function public.wc92_claim(p_kind text, p_item uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); holder uuid;
begin
  perform public.wc61_assert_active();
  if public.wc92_rank(me) < 3 then raise exception 'Staff only'; end if;
  delete from public.wc92_claims where created_at < now() - interval '2 hours';
  if not p_on then delete from public.wc92_claims where kind = p_kind and item_id = p_item and (user_id = me or public.wc92_may_act(me, user_id)); return; end if;
  insert into public.wc92_claims (kind, item_id, user_id) values (p_kind, p_item, me) on conflict do nothing;
  select user_id into holder from public.wc92_claims where kind = p_kind and item_id = p_item;
  if holder <> me then raise exception '@% already has this one', (select username from public.profiles where id = holder); end if;
end $$;

-- Things that were waiting on somebody. Only these count for mod of the week, so nobody wins by banning people.
create or replace function public.wc92_helped(p_from timestamptz, p_to timestamptz) returns table (user_id uuid, n bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.actor_id, count(*) from public.wc92_log l join public.profiles u on u.id = l.actor_id and not u.suspended
  where l.created_at >= p_from and l.created_at < p_to and l.action in ('approve_post', 'remove_post', 'resolve_flag', 'resolve_report', 'approve_song', 'reject_song', 'server_open', 'server_no')
    and public.wc92_rank(l.actor_id) in (3, 4) and l.about_id is distinct from l.actor_id
  group by 1 order by 2 desc, min(l.created_at) limit 20;
$$;
-- Last week's winner, Monday to Monday. Anybody signed in can see who has it.
create or replace function public.wc92_crown() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select (select jsonb_build_object('id', u.id, 'username', u.username, 'n', h.n)
    from public.wc92_helped((date_trunc('week', now() at time zone 'utc') - interval '7 days') at time zone 'utc', date_trunc('week', now() at time zone 'utc') at time zone 'utc') h join public.profiles u on u.id = h.user_id limit 1)
  where auth.uid() is not null;
$$;

create or replace function public.wc92_now() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select s.post_id from public.wc92_spotlight s join public.posts p on p.id = s.post_id join public.profiles u on u.id = p.user_id
  where not s.ended and s.created_at > now() - interval '24 hours' and p.status = 'published' and p.kind = 'post' and p.expires_at is null and not u.suspended
    and s.id = (select id from public.wc92_spotlight order by created_at desc, id limit 1);
$$;
-- Picks today's spotlight, or takes it down when there's no post. It lasts a day.
create or replace function public.wc92_pick(p_post uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); author uuid; words text;
begin
  perform public.wc61_assert_active();
  if public.wc92_rank(me) < 3 then raise exception 'Staff only'; end if;
  if p_post is null then update public.wc92_spotlight set ended = true where not ended; return; end if;
  select p.user_id, p.caption into author, words from public.posts p join public.profiles u on u.id = p.user_id and not u.suspended where p.id = p_post and p.status = 'published' and p.kind = 'post' and p.expires_at is null and p.audience = 'public';
  if author is null then raise exception 'That post can''t be picked'; end if;
  if author = me then raise exception 'Pick somebody else''s post'; end if;
  if public.wc92_now() = p_post then return; end if;
  if exists (select 1 from public.wc92_spotlight s join public.posts p on p.id = s.post_id where p.user_id = author and s.created_at > now() - interval '7 days' and s.post_id <> p_post) then raise exception 'They were picked this week. Give somebody else a turn'; end if;
  update public.wc92_spotlight set ended = true where not ended;
  insert into public.wc92_spotlight (post_id, by_id) values (p_post, me);
  insert into public.wc61_notifications (recipient_id, actor_id, kind, post_id, source_key) values (author, me, 'spotlight', p_post, 'spotlight:' || p_post || ':' || author) on conflict (source_key) do nothing;
  perform public.wc92_add(me, 'spotlight', author, words);
end $$;

create or replace function public.wc92_board() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('rank', public.wc92_rank(auth.uid()),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'id', c.item_id, 'user_id', c.user_id, 'username', u.username)), '[]'::jsonb) from public.wc92_claims c join public.profiles u on u.id = c.user_id where c.created_at > now() - interval '2 hours'),
    'reports', (select coalesce(jsonb_object_agg(r.id, u.username), '{}'::jsonb) from public.reports r left join public.posts p on p.id = r.post_id join public.profiles u on u.id = coalesce(r.profile_id, p.user_id) where not r.resolved),
    'servers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'about', s.about, 'at', s.created_at, 'by', u.username) order by s.created_at), '[]'::jsonb) from public.wc91_servers s left join public.profiles u on u.id = s.creator_id where s.status = 'asked'),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'by', a.username, 'action', l.action, 'about', b.username, 'detail', l.detail, 'at', l.created_at) order by l.created_at desc), '[]'::jsonb)
      from (select * from public.wc92_log order by created_at desc limit 100) l left join public.profiles a on a.id = l.actor_id left join public.profiles b on b.id = l.about_id),
    'week', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'username', u.username, 'name', coalesce(nullif(u.display_name, ''), u.username), 'avatar_url', u.avatar_url, 'n', h.n)), '[]'::jsonb) from public.wc92_helped(date_trunc('week', now() at time zone 'utc') at time zone 'utc', now() + interval '1 minute') h join public.profiles u on u.id = h.user_id),
    'crown', public.wc92_crown(), 'spotlight', public.wc92_now())
  where public.wc92_rank(auth.uid()) >= 3;
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc92\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('wc92_claim', 'wc92_crown', 'wc92_pick', 'wc92_board') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
