-- Planned lives, live helpers, guestbooks, time capsules, slow mail, photo chains, doodle boards and blind posts.
-- Run after live.sql and live-extras.sql. Everything is read and written by the app's server (service role), which passes who is asking.
-- Text and pictures are safety-checked by the server before any of these functions is called.

create table if not exists public.wc72_plans (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  starts_at timestamptz not null,
  is_public boolean not null default false,
  told boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists wc72_plans_host on public.wc72_plans (host_id);
create index if not exists wc72_plans_due on public.wc72_plans (starts_at) where not told;
create table if not exists public.wc72_plan_people (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.wc72_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  unique (plan_id, user_id)
);
create index if not exists wc72_plan_people_user on public.wc72_plan_people (user_id);

create table if not exists public.wc72_guestbook (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists wc72_guestbook_owner on public.wc72_guestbook (owner_id, created_at desc);
create index if not exists wc72_guestbook_author on public.wc72_guestbook (author_id);

create table if not exists public.wc72_capsules (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  photo_path text unique,
  opens_at timestamptz not null,
  told boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists wc72_capsules_author on public.wc72_capsules (author_id);
create index if not exists wc72_capsules_due on public.wc72_capsules (opens_at) where not told;

create table if not exists public.wc72_letters (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  arrives_at timestamptz not null,
  told boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists wc72_letters_to on public.wc72_letters (recipient_id, arrives_at desc);
create index if not exists wc72_letters_from on public.wc72_letters (sender_id, created_at desc);
create index if not exists wc72_letters_due on public.wc72_letters (arrives_at) where not told;

create table if not exists public.wc72_chains (
  id uuid primary key default gen_random_uuid(),
  starter_id uuid not null references public.profiles(id) on delete cascade,
  topic text not null check (char_length(btrim(topic)) between 1 and 60),
  created_at timestamptz not null default now()
);
create index if not exists wc72_chains_by on public.wc72_chains (starter_id);
create table if not exists public.wc72_links (
  id uuid primary key default gen_random_uuid(),
  chain_id uuid not null references public.wc72_chains(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  photo_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists wc72_links_chain on public.wc72_links (chain_id, created_at);
create index if not exists wc72_links_user on public.wc72_links (user_id);

create table if not exists public.wc72_doodles (
  chat_id uuid primary key references public.wc3_chats(id) on delete cascade,
  photo_path text unique,
  version int not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists wc72_doodles_by on public.wc72_doodles (updated_by);

create table if not exists public.wc72_blind (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 280),
  photo_path text unique,
  created_at timestamptz not null default now()
);
create index if not exists wc72_blind_new on public.wc72_blind (created_at desc);
create index if not exists wc72_blind_author on public.wc72_blind (author_id);
create table if not exists public.wc72_blind_votes (
  id uuid primary key default gen_random_uuid(),
  blind_id uuid not null references public.wc72_blind(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  up boolean not null,
  unique (blind_id, user_id)
);
create index if not exists wc72_blind_votes_user on public.wc72_blind_votes (user_id);

alter table public.wc70_people add column if not exists helper boolean not null default false; -- the host lets them mute and remove people
alter table public.wc61_notifications drop constraint if exists wc61_notifications_kind_check;
alter table public.wc61_notifications add constraint wc61_notifications_kind_check
  check (kind = any (array['comment', 'follow', 'like', 'message', 'group_invite', 'live', 'plan', 'guestbook', 'letter', 'capsule', 'chain', 'invite']));

-- ===== Shared =====
create or replace function public.wc72_person(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', id, 'username', username, 'avatar_url', avatar_url) from public.profiles where id = p_user;
$$;
-- Can these two see each other's things at all?
create or replace function public.wc72_ok(p_user uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = p_other and not suspended) and not public.wc67_blocked(p_user, p_other);
$$;
create or replace function public.wc72_friends(p_user uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user <> p_other and public.wc72_ok(p_user, p_other) and public.wc3_mutual(p_user, p_other);
$$;
create or replace function public.wc72_path_used(p_path text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc_group_pictures where photo_path = p_path) or exists (select 1 from public.wc69_stickers where photo_path = p_path)
    or exists (select 1 from public.wc72_capsules where photo_path = p_path) or exists (select 1 from public.wc72_links where photo_path = p_path)
    or exists (select 1 from public.wc72_doodles where photo_path = p_path) or exists (select 1 from public.wc72_blind where photo_path = p_path);
$$;

-- In-app notification plus a phone alert. Never lets a problem here break what the person was doing.
create or replace function public.wc72_note(p_to uuid[], p_from uuid, p_kind text, p_key text, p_body text, p_url text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare push uuid[]; who text; secret text;
begin
  begin
    insert into public.wc61_notifications (recipient_id, actor_id, kind, source_key) select distinct r, p_from, p_kind, p_kind || ':' || p_key || ':' || r from unnest(p_to) r on conflict do nothing;
  exception when others then return;
  end;
  begin
    select array_agg(distinct r) into push from unnest(p_to) r where exists (select 1 from public.wc65_push_subscriptions s where s.user_id = r)
      and coalesce((select p.posts from public.wc65_push_prefs p where p.user_id = r), true);
    select username into who from public.profiles where id = p_from;
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
    if push is not null and secret is not null then
      perform net.http_post(url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify', headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
        body := jsonb_build_object('recipients', to_jsonb(push[1:200]), 'title', '@' || who, 'body', p_body, 'url', p_url, 'tag', p_kind || '-' || p_key));
    end if;
  exception when others then null;
  end;
end $$;

-- ===== Planned lives =====
create or replace function public.wc72_plan_seen(p_user uuid, p public.wc72_plans) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p.host_id = p_user or (public.wc72_ok(p_user, p.host_id) and (case when p.is_public then (select public_on from public.wc70_settings) else public.wc3_mutual(p_user, p.host_id) end));
$$;
create or replace function public.wc72_plan_add(p_user uuid, p_title text, p_at timestamptz, p_public boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.wc70_settings;
begin
  perform public.wc67_assert_user(p_user);
  select * into s from public.wc70_settings;
  if not s.lives_on and not public.is_staff(p_user) then raise exception 'Lives are turned off right now'; end if;
  if p_public and not (s.public_on and public.wc70_is_adult(p_user)) then raise exception 'Public lives are for members approved as 18+. Ask a moderator'; end if;
  if p_at < now() + interval '5 minutes' or p_at > now() + interval '30 days' then raise exception 'Pick a time in the next 30 days'; end if;
  if (select count(*) from public.wc72_plans where host_id = p_user and starts_at > now()) >= 3 then raise exception 'You can plan 3 lives at a time'; end if;
  insert into public.wc72_plans (host_id, title, starts_at, is_public) values (p_user, btrim(p_title), p_at, p_public);
end $$;
create or replace function public.wc72_plan_join(p_user uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.wc72_plans;
begin
  perform public.wc67_assert_user(p_user);
  select * into p from public.wc72_plans where id = p_id and not told;
  if not found or p.host_id = p_user or not public.wc72_plan_seen(p_user, p) then raise exception 'That live isn''t planned anymore'; end if;
  if p_on then insert into public.wc72_plan_people (plan_id, user_id) values (p_id, p_user) on conflict do nothing;
  else delete from public.wc72_plan_people where plan_id = p_id and user_id = p_user; end if;
end $$;
create or replace function public.wc72_plan_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'starts_at', p.starts_at, 'is_public', p.is_public, 'host', public.wc72_person(p.host_id), 'mine', p.host_id = p_user,
    'going', (select count(*) from public.wc72_plan_people x where x.plan_id = p.id), 'joined', exists (select 1 from public.wc72_plan_people x where x.plan_id = p.id and x.user_id = p_user)) order by p.starts_at), '[]'::jsonb)
  from (select * from public.wc72_plans q where not q.told and q.starts_at > now() and public.wc72_plan_seen(p_user, q) order by q.starts_at limit 30) p;
$$;

-- ===== Live helpers =====
create or replace function public.wc72_is_helper(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc70_people x join public.wc70_lives l on l.id = x.live_id and l.ended_at is null where x.live_id = p_live and x.user_id = p_user and x.helper and x.role <> 'removed');
$$;
create or replace function public.wc72_helper(p_live uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc70_lives where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null) then raise exception 'Only the host can do that'; end if;
  if p_on and (select count(*) from public.wc70_people where live_id = p_live and helper) >= 3 then raise exception 'You can have 3 helpers'; end if;
  update public.wc70_people set helper = p_on where live_id = p_live and user_id = p_user and user_id <> auth.uid() and role <> 'removed';
end $$;

-- ===== Invites =====
-- The table and wc72_invited() are in live.sql, because deciding who can watch depends on them.
-- An invite is also a pass to go up on the panel. The host stays in charge: they can turn joining off, and anyone taken off needs the host to come back.
create or replace function public.wc72_may_step_up(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (public.wc70_is_owner(p_user) or exists (select 1 from public.wc70_people x where x.live_id = p_live and x.user_id = p_user and x.was_up and not x.benched and x.role <> 'removed')
    or exists (select 1 from public.wc72_invites i join public.wc70_lives l on l.id = i.live_id and l.ended_at is null
    where i.live_id = p_live and i.user_id = p_user and i.status = 'yes' and i.stage and (l.allow_ask or i.by_id = l.host_id)
      and not exists (select 1 from public.wc70_people x where x.live_id = p_live and ((x.user_id = p_user and x.benched) or (x.user_id = i.by_id and x.role = 'removed')))))
    and public.wc70_can_talk(p_user, p_live);
$$;
create or replace function public.wc72_step_up(p_live uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  perform 1 from public.wc70_lives where id = p_live and ended_at is null for update;
  if not found then raise exception 'This live is over'; end if;
  if not public.wc72_may_step_up(me, p_live) then raise exception 'You can''t go up right now. Ask the host to let you in'; end if;
  if (select count(*) from public.wc70_people where live_id = p_live and role = 'stage' and user_id <> me) >= 19 then raise exception 'The panel is full. Try again when somebody steps off'; end if;
  if exists (select 1 from public.wc70_people x where x.live_id = p_live and x.role = 'stage' and public.wc67_blocked(x.user_id, me)) then raise exception 'You can''t go up with the people on right now'; end if;
  update public.wc70_people set role = 'stage', muted = muted and was_up, was_up = false, sent = '[]'::jsonb where live_id = p_live and user_id = me and role in ('watching', 'asking');
end $$;
create or replace function public.wc72_invite(p_live uuid, p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); l public.wc70_lives; answer text; back boolean := false;
begin
  perform public.wc61_assert_active();
  select * into l from public.wc70_lives where id = p_live and ended_at is null;
  if not found or not public.wc70_can_watch(me, p_live) or not exists (select 1 from public.wc70_people where live_id = p_live and user_id = me and role <> 'removed') then raise exception 'Join the live first'; end if;
  if p_user in (me, l.host_id) or not public.wc72_ok(me, p_user) or public.wc67_blocked(p_user, l.host_id) or exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user and role = 'removed') then raise exception 'You can''t invite them to this one'; end if;
  if (select count(*) from public.wc72_invites where by_id = me and created_at > now() - interval '1 hour') >= 20 then raise exception 'That''s a lot of invites. Try again later'; end if;
  if l.host_id = me then
    update public.wc70_people set benched = false where live_id = p_live and user_id = p_user and benched;
    back := found;
  elsif exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user and benched) then raise exception 'Only the host can bring them back up'; end if;
  answer := case when l.is_public or l.host_id = me or public.wc3_mutual(p_user, l.host_id) then 'yes' else 'wait' end;
  insert into public.wc72_invites as i (live_id, user_id, by_id, status, stage) values (p_live, p_user, me, answer, true)
    on conflict (live_id, user_id) do update set stage = true, by_id = me, status = 'yes' where back or (i.status = 'yes' and not i.stage) or (l.host_id = me and i.status <> 'yes');
  if not found then raise exception 'They''ve already been invited'; end if;
  if answer = 'yes' then perform public.wc72_note(array[p_user], me, 'invite', p_live::text, 'invited you up on a live', '/live/' || p_live::text); end if;
  return case when answer = 'yes' and l.is_public and not public.wc70_is_adult(p_user) then 'watch' else answer end;
end $$;
create or replace function public.wc72_invite_answer(p_live uuid, p_user uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid;
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc70_lives where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null) then raise exception 'Only the host can do that'; end if;
  update public.wc72_invites set status = case when p_yes then 'yes' else 'no' end where live_id = p_live and user_id = p_user and status = 'wait' returning by_id into who;
  if who is not null and p_yes then perform public.wc72_note(array[p_user], who, 'invite', p_live::text, 'invited you up on a live', '/live/' || p_live::text); end if;
end $$;
-- Who you could invite: people you follow, or anyone by username.
create or replace function public.wc72_invite_find(p_live uuid, p_text text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.wc72_person(q.id) || jsonb_build_object('invited', exists (select 1 from public.wc72_invites i where i.live_id = p_live and i.user_id = q.id and i.stage and not exists (select 1 from public.wc70_people x where x.live_id = p_live and x.user_id = q.id and x.benched))) order by q.username), '[]'::jsonb)
  from (select p.id, p.username from public.profiles p
    where p.id <> auth.uid() and public.wc70_can_watch(auth.uid(), p_live) and public.wc72_ok(auth.uid(), p.id)
      and not exists (select 1 from public.wc70_people x where x.live_id = p_live and x.user_id = p.id and (x.role in ('removed', 'stage') or (x.benched and not exists (select 1 from public.wc70_lives l where l.id = p_live and l.host_id = auth.uid()))))
      and case when btrim(coalesce(p_text, '')) = '' then exists (select 1 from public.user_follows f where f.follower_id = auth.uid() and f.following_id = p.id)
        else starts_with(p.username, lower(ltrim(btrim(p_text), '@'))) end
    order by p.username limit 30) q;
$$;

-- ===== Guestbook: friends sign your profile, once a day each =====
create or replace function public.wc72_guestbook_add(p_user uuid, p_owner uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare gid uuid;
begin
  perform public.wc67_assert_user(p_user);
  if not public.wc72_friends(p_user, p_owner) then raise exception 'You can sign once you follow each other'; end if;
  if exists (select 1 from public.wc72_guestbook where owner_id = p_owner and author_id = p_user and created_at > now() - interval '1 day') then raise exception 'You already signed today'; end if;
  insert into public.wc72_guestbook (owner_id, author_id, body) values (p_owner, p_user, btrim(p_body)) returning id into gid;
  perform public.wc72_note(array[p_owner], p_user, 'guestbook', gid::text, 'signed your guestbook', '/notifications');
end $$;
create or replace function public.wc72_guestbook_list(p_user uuid, p_owner uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'can_sign', public.wc72_friends(p_user, p_owner) and not exists (select 1 from public.wc72_guestbook where owner_id = p_owner and author_id = p_user and created_at > now() - interval '1 day'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'body', g.body, 'at', g.created_at, 'by', public.wc72_person(g.author_id), 'can_remove', p_user in (g.owner_id, g.author_id) or public.is_staff(p_user)) order by g.created_at desc)
      from (select * from public.wc72_guestbook where owner_id = p_owner and public.wc72_ok(p_user, author_id) order by created_at desc limit 50) g), '[]'::jsonb))
  where p_user = p_owner or public.wc72_ok(p_user, p_owner);
$$;

-- ===== Time capsules: sealed until the day you picked, even for you. Friends see them once they open. =====
create or replace function public.wc72_capsule_add(p_user uuid, p_body text, p_path text, p_at timestamptz) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if p_at < now() + interval '1 hour' or p_at > now() + interval '5 years' then raise exception 'Pick a day between tomorrow and 5 years from now'; end if;
  if (select count(*) from public.wc72_capsules where author_id = p_user and opens_at > now()) >= 20 then raise exception 'You can have 20 sealed capsules'; end if;
  insert into public.wc72_capsules (author_id, body, photo_path, opens_at) values (p_user, btrim(p_body), p_path, p_at);
end $$;
create or replace function public.wc72_capsule_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'by', public.wc72_person(c.author_id), 'mine', c.author_id = p_user, 'opens_at', c.opens_at, 'at', c.created_at, 'open', c.opens_at <= now(),
    'body', case when c.opens_at <= now() then c.body end, 'photo', case when c.opens_at <= now() then c.photo_path end, 'can_remove', c.author_id = p_user or (public.is_staff(p_user) and c.opens_at <= now()))
    order by (c.opens_at > now()), case when c.opens_at > now() then c.opens_at end, c.opens_at desc), '[]'::jsonb)
  from (select * from public.wc72_capsules k where k.author_id = p_user or public.wc72_friends(p_user, k.author_id) order by abs(extract(epoch from k.opens_at - now())) limit 60) c;
$$;

-- ===== Slow mail: takes one to two days =====
create or replace function public.wc72_letter_add(p_user uuid, p_to uuid, p_body text) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare a timestamptz := now() + interval '24 hours' + random() * interval '24 hours';
begin
  perform public.wc67_assert_user(p_user);
  if not public.wc72_friends(p_user, p_to) then raise exception 'You can write to people who follow you back'; end if;
  if (select count(*) from public.wc72_letters where sender_id = p_user and created_at > now() - interval '1 day') >= 5 then raise exception 'That''s 5 letters today. Write more tomorrow'; end if;
  insert into public.wc72_letters (sender_id, recipient_id, body, arrives_at) values (p_user, p_to, btrim(p_body), a);
  return a;
end $$;
create or replace function public.wc72_letter_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'inbox', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'by', public.wc72_person(l.sender_id), 'here', l.arrives_at <= now(), 'read', l.read_at is not null, 'at', l.created_at,
        'body', case when l.arrives_at <= now() then l.body end) order by l.arrives_at desc)
      from (select * from public.wc72_letters where recipient_id = p_user and public.wc72_ok(p_user, sender_id) order by arrives_at desc limit 60) l), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'to', public.wc72_person(l.recipient_id), 'here', l.arrives_at <= now(), 'arrives_at', l.arrives_at, 'at', l.created_at, 'body', l.body) order by l.created_at desc)
      from (select * from public.wc72_letters where sender_id = p_user order by created_at desc limit 30) l), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(public.wc72_person(f.following_id)) from public.user_follows f where f.follower_id = p_user and public.wc72_friends(p_user, f.following_id)), '[]'::jsonb));
$$;
create or replace function public.wc72_letter_read(p_user uuid, p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc72_letters set read_at = coalesce(read_at, now()) where id = p_id and recipient_id = p_user and arrives_at <= now();
$$;

-- ===== Photo chains: the next photo comes from a friend of whoever posted last =====
create or replace function public.wc72_chain_seen(p_user uuid, p_chain uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc72_chains c where c.id = p_chain and (c.starter_id = p_user or (public.wc72_ok(p_user, c.starter_id)
    and exists (select 1 from public.wc72_links l where l.chain_id = c.id and (l.user_id = p_user or public.wc72_friends(p_user, l.user_id))))));
$$;
create or replace function public.wc72_chain_can_add(p_user uuid, p_chain uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc72_chain_seen(p_user, p_chain) and (select count(*) from public.wc72_links where chain_id = p_chain) < 50
    and coalesce((select public.wc72_friends(p_user, l.user_id) from public.wc72_links l where l.chain_id = p_chain order by l.created_at desc limit 1), false);
$$;
create or replace function public.wc72_chain_add(p_user uuid, p_chain uuid, p_topic text, p_path text, p_caption text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare cid uuid := p_chain; before uuid; lid uuid;
begin
  perform public.wc67_assert_user(p_user);
  if cid is null then
    if (select count(*) from public.wc72_chains where starter_id = p_user and created_at > now() - interval '1 day') >= 3 then raise exception 'You can start 3 chains a day'; end if;
    insert into public.wc72_chains (starter_id, topic) values (p_user, btrim(p_topic)) returning id into cid;
  else
    perform 1 from public.wc72_chains where id = cid for update;
    if not public.wc72_chain_can_add(p_user, cid) then raise exception 'The next photo has to come from a friend of whoever posted last'; end if;
    select user_id into before from public.wc72_links where chain_id = cid order by created_at desc limit 1;
  end if;
  insert into public.wc72_links (chain_id, user_id, photo_path, caption) values (cid, p_user, p_path, btrim(coalesce(p_caption, ''))) returning id into lid;
  if before is not null then perform public.wc72_note(array[before], p_user, 'chain', lid::text, 'added to your photo chain', '/together?tab=chains'); end if;
end $$;
create or replace function public.wc72_chain_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'topic', c.topic, 'by', public.wc72_person(c.starter_id), 'can_add', public.wc72_chain_can_add(p_user, c.id),
    'links', (select jsonb_agg(jsonb_build_object('id', l.id, 'by', public.wc72_person(l.user_id), 'photo', l.photo_path, 'caption', l.caption, 'can_remove', p_user in (l.user_id, c.starter_id) or public.is_staff(p_user)) order by l.created_at)
      from public.wc72_links l where l.chain_id = c.id and (l.user_id = p_user or public.wc72_ok(p_user, l.user_id)))) order by c.last desc), '[]'::jsonb)
  from (select q.*, (select max(l.created_at) from public.wc72_links l where l.chain_id = q.id) last from public.wc72_chains q where public.wc72_chain_seen(p_user, q.id) order by last desc nulls last limit 15) c;
$$;

-- ===== Doodle board: one picture per group chat. p_base stops two people from drawing over each other. =====
create or replace function public.wc72_doodle_save(p_user uuid, p_chat uuid, p_base int, p_path text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare d public.wc72_doodles;
begin
  perform public.wc67_assert_user(p_user);
  if not public.wc61_member_exists(p_chat, p_user) or not exists (select 1 from public.wc3_chats where id = p_chat and kind = 'group') then raise exception 'This group is not available'; end if;
  insert into public.wc72_doodles (chat_id, photo_path, version, updated_by) values (p_chat, null, 0, p_user) on conflict do nothing;
  select * into d from public.wc72_doodles where chat_id = p_chat for update;
  if d.version <> p_base then raise exception 'NEWER'; end if;
  update public.wc72_doodles set photo_path = p_path, version = version + 1, updated_by = p_user, updated_at = now() where chat_id = p_chat;
  return d.photo_path;
end $$;
create or replace function public.wc72_doodle(p_user uuid, p_chat uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('version', coalesce(d.version, 0), 'photo', d.photo_path, 'by', case when d.photo_path is not null then public.wc72_person(d.updated_by) end)
  from (select 1) x left join public.wc72_doodles d on d.chat_id = p_chat where public.wc61_member_exists(p_chat, p_user);
$$;

-- ===== Blind posts: no name until you vote =====
create or replace function public.wc72_blind_add(p_user uuid, p_body text, p_path text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if (select count(*) from public.wc72_blind where author_id = p_user and created_at > now() - interval '1 day') >= 3 then raise exception 'You can make 3 blind posts a day'; end if;
  insert into public.wc72_blind (author_id, body, photo_path) values (p_user, btrim(p_body), p_path);
end $$;
create or replace function public.wc72_blind_vote(p_user uuid, p_id uuid, p_up boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid;
begin
  perform public.wc67_assert_user(p_user);
  select author_id into a from public.wc72_blind where id = p_id;
  if a is null or a = p_user or not public.wc72_ok(p_user, a) then raise exception 'You can''t vote on this one'; end if;
  insert into public.wc72_blind_votes (blind_id, user_id, up) values (p_id, p_user, p_up) on conflict do nothing;
  if not found then raise exception 'You already voted'; end if;
end $$;
create or replace function public.wc72_blind_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'body', b.body, 'photo', b.photo_path, 'at', b.created_at, 'mine', b.author_id = p_user, 'vote', v.up,
    'by', case when b.author_id = p_user or v.up is not null then public.wc72_person(b.author_id) end,
    'yes', case when b.author_id = p_user or v.up is not null then (select count(*) from public.wc72_blind_votes x where x.blind_id = b.id and x.up) end,
    'no', case when b.author_id = p_user or v.up is not null then (select count(*) from public.wc72_blind_votes x where x.blind_id = b.id and not x.up) end,
    'can_remove', b.author_id = p_user or public.is_staff(p_user)) order by b.created_at desc), '[]'::jsonb)
  from (select * from public.wc72_blind q where q.created_at > now() - interval '30 days' and (q.author_id = p_user or public.wc72_ok(p_user, q.author_id)) order by q.created_at desc limit 40) b
  left join public.wc72_blind_votes v on v.blind_id = b.id and v.user_id = p_user;
$$;

-- ===== Take down and report. Returns the picture to delete, if there was one. =====
create or replace function public.wc72_remove(p_user uuid, p_kind text, p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare staff boolean := public.is_staff(p_user); path text; cid uuid; ok boolean := false;
begin
  if p_kind = 'guestbook' then delete from public.wc72_guestbook where id = p_id and (staff or p_user in (owner_id, author_id)); ok := found;
  elsif p_kind = 'plan' then delete from public.wc72_plans where id = p_id and (staff or host_id = p_user); ok := found;
  elsif p_kind = 'letter' then delete from public.wc72_letters where id = p_id and (recipient_id = p_user and arrives_at <= now() or sender_id = p_user and arrives_at > now()); ok := found;
  elsif p_kind = 'capsule' then delete from public.wc72_capsules where id = p_id and (staff and opens_at <= now() or author_id = p_user) returning photo_path into path; ok := found;
  elsif p_kind = 'blind' then delete from public.wc72_blind where id = p_id and (staff or author_id = p_user) returning photo_path into path; ok := found;
  elsif p_kind = 'link' then
    delete from public.wc72_links l using public.wc72_chains c where l.id = p_id and c.id = l.chain_id and (staff or p_user in (l.user_id, c.starter_id)) returning l.photo_path, l.chain_id into path, cid; ok := found;
    delete from public.wc72_chains c where c.id = cid and not exists (select 1 from public.wc72_links where chain_id = c.id);
  end if;
  if not ok then raise exception 'You can''t remove that'; end if;
  return path;
end $$;
create or replace function public.wc72_report(p_user uuid, p_kind text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid; what text;
begin
  perform public.wc67_assert_user(p_user);
  if p_kind = 'guestbook' then select author_id, body into who, what from public.wc72_guestbook where id = p_id;
  elsif p_kind = 'letter' then select sender_id, body into who, what from public.wc72_letters where id = p_id and recipient_id = p_user and arrives_at <= now();
  elsif p_kind = 'capsule' then select author_id, body into who, what from public.wc72_capsules where id = p_id and opens_at <= now() and public.wc72_friends(p_user, author_id);
  elsif p_kind = 'blind' then select author_id, body into who, what from public.wc72_blind where id = p_id;
  elsif p_kind = 'link' then select user_id, caption into who, what from public.wc72_links where id = p_id and public.wc72_chain_seen(p_user, chain_id);
  elsif p_kind = 'doodle' then select updated_by, 'drawing' into who, what from public.wc72_doodles where chat_id = p_id and public.wc61_member_exists(p_id, p_user); end if;
  if who is null then raise exception 'That''s already gone'; end if;
  insert into public.reports (reporter_id, profile_id, reason) values (p_user, who, left(upper(p_kind) || ' "' || left(what, 300) || '": ' || btrim(p_reason), 500));
end $$;

-- ===== Runs every minute: planned lives starting, letters arriving, capsules opening =====
create or replace function public.wc72_tick() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; p public.wc72_plans;
begin
  for p in update public.wc72_plans set told = true where not told and starts_at <= now() returning * loop
    if p.starts_at > now() - interval '30 minutes' then
      perform public.wc72_note(coalesce((select array_agg(x.user_id) from public.wc72_plan_people x where x.plan_id = p.id and public.wc72_plan_seen(x.user_id, p)), '{}') || p.host_id, p.host_id, 'plan', p.id::text, 'It''s time: ' || p.title, '/live');
    end if;
  end loop;
  for r in update public.wc72_letters set told = true where not told and arrives_at <= now() returning * loop
    if public.wc72_ok(r.recipient_id, r.sender_id) then perform public.wc72_note(array[r.recipient_id], r.sender_id, 'letter', r.id::text, 'sent you a letter. It just arrived', '/together?tab=mail'); end if;
  end loop;
  for r in update public.wc72_capsules set told = true where not told and opens_at <= now() returning * loop
    perform public.wc72_note(array[r.author_id], r.author_id, 'capsule', r.id::text, 'Your time capsule just opened', '/together?tab=capsules');
  end loop;
end $$;

do $$ declare t text; f record; begin
  foreach t in array array['invites', 'plans', 'plan_people', 'guestbook', 'capsules', 'letters', 'chains', 'links', 'doodles', 'blind', 'blind_votes'] loop
    execute format('alter table public.wc72_%s enable row level security', t);
    execute format('revoke all on public.wc72_%s from public, anon, authenticated', t);
    execute format('grant all on public.wc72_%s to service_role', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc72\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('wc72_helper', 'wc72_step_up', 'wc72_invite', 'wc72_invite_answer', 'wc72_invite_find') then execute format('grant execute on function %s to authenticated', f.sig);
    else execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('wc72-tick', '* * * * *', 'select public.wc72_tick()');
  end if;
end $$;
