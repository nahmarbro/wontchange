-- Servers: public spaces for one thing people are into, with channels to talk and share photos in.
-- Staff make them. Members can ask for one, and staff say yes or no.
-- Words and photos are safety-checked by servers.functions.ts, which is the only thing that can write a message or a name.

create table if not exists public.wc91_servers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 30),
  about text not null default '' check (char_length(about) <= 160),
  rules text not null default '' check (char_length(rules) <= 600),
  color text not null default '#ffd400' check (color ~ '^#[0-9a-f]{6}$'),
  status text not null default 'open' check (status in ('asked', 'open', 'closed')),
  creator_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.wc91_channels (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.wc91_servers(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9-]{2,20}$'),
  kind text not null default 'talk' check (kind in ('talk', 'photos')),
  position int not null default 0,
  unique (server_id, name)
);
create table if not exists public.wc91_members (
  server_id uuid not null references public.wc91_servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'mod', 'head')),
  muted_until timestamptz,
  seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (server_id, user_id)
);
create index if not exists wc91_members_user on public.wc91_members (user_id);
create table if not exists public.wc91_bans (
  server_id uuid not null references public.wc91_servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (server_id, user_id)
);
create index if not exists wc91_bans_user on public.wc91_bans (user_id);
create table if not exists public.wc91_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.wc91_channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 1000),
  photo_path text unique,
  reply_to uuid references public.wc91_messages(id) on delete set null,
  removed boolean not null default false,
  created_at timestamptz not null default now(),
  check (btrim(body) <> '' or photo_path is not null)
);
create index if not exists wc91_messages_channel on public.wc91_messages (channel_id, created_at desc);
create index if not exists wc91_messages_user on public.wc91_messages (user_id, created_at desc);
create index if not exists wc91_messages_reply on public.wc91_messages (reply_to) where reply_to is not null;
create table if not exists public.wc91_hearts (
  message_id uuid not null references public.wc91_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (message_id, user_id)
);
create index if not exists wc91_hearts_user on public.wc91_hearts (user_id);
do $$ declare t text; begin
  foreach t in array array['wc91_servers', 'wc91_channels', 'wc91_members', 'wc91_bans', 'wc91_messages', 'wc91_hearts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- 5 the app's owner, 4 staff and co-owners, 3 whoever runs the server, 2 its mods, 1 a member, 0 nobody.
create or replace function public.wc91_rank(p_user uuid, p_server uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.wc82_is_top(p_user) then 5 when public.wc70_is_owner(p_user) or public.is_staff(p_user) then 4
    else coalesce((select case role when 'head' then 3 when 'mod' then 2 else 1 end from public.wc91_members where server_id = p_server and user_id = p_user), 0) end;
$$;
create or replace function public.wc91_banned(p_user uuid, p_server uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc91_bans where server_id = p_server and user_id = p_user) and public.wc91_rank(p_user, p_server) < 4;
$$;
create or replace function public.wc91_who(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', id, 'username', username, 'name', coalesce(nullif(display_name, ''), username), 'avatar_url', avatar_url) from public.profiles where id = p_user;
$$;

create or replace function public.wc91_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('staff', public.wc91_rank(auth.uid(), null) >= 4,
    'servers', (select coalesce(jsonb_agg(to_jsonb(q) order by q.joined desc, q.today desc, q.members desc, q.name), '[]'::jsonb) from (
      select s.id, s.slug, s.name, s.about, s.color, m.user_id is not null as joined,
        (select count(*) from public.wc91_members x where x.server_id = s.id) as members,
        (select count(*) from public.wc91_messages g join public.wc91_channels c on c.id = g.channel_id where c.server_id = s.id and not g.removed and g.created_at > now() - interval '24 hours') as today,
        m.user_id is not null and exists (select 1 from public.wc91_messages g join public.wc91_channels c on c.id = g.channel_id where c.server_id = s.id and not g.removed and g.user_id <> auth.uid() and g.created_at > m.seen_at) as fresh
      from public.wc91_servers s left join public.wc91_members m on m.server_id = s.id and m.user_id = auth.uid()
      where s.status = 'open' and not public.wc91_banned(auth.uid(), s.id)) q),
    'asked', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'about', s.about, 'color', s.color, 'mine', s.creator_id = auth.uid(), 'by', (select username from public.profiles where id = s.creator_id)) order by s.created_at), '[]'::jsonb)
      from public.wc91_servers s where s.status = 'asked' and (s.creator_id = auth.uid() or public.wc91_rank(auth.uid(), null) >= 4)))
  where auth.uid() is not null;
$$;

create or replace function public.wc91_open(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'about', s.about, 'rules', s.rules, 'color', s.color,
    'rank', public.wc91_rank(auth.uid(), s.id), 'joined', me.user_id is not null, 'muted_until', case when me.muted_until > now() then me.muted_until end,
    'members', (select count(*) from public.wc91_members x where x.server_id = s.id),
    'channels', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind) order by c.position, c.name), '[]'::jsonb) from public.wc91_channels c where c.server_id = s.id),
    'people', (select coalesce(jsonb_agg(public.wc91_who(q.user_id) || jsonb_build_object('role', q.role, 'rank', public.wc91_rank(q.user_id, s.id), 'muted', coalesce(q.muted_until > now(), false)) order by array_position(array['head', 'mod', 'member'], q.role), q.joined_at), '[]'::jsonb)
      from (select x.* from public.wc91_members x join public.profiles u on u.id = x.user_id and not u.suspended where x.server_id = s.id and not public.wc67_blocked(auth.uid(), x.user_id) order by array_position(array['head', 'mod', 'member'], x.role), x.joined_at limit 200) q),
    'banned', case when public.wc91_rank(auth.uid(), s.id) >= 2 then (select coalesce(jsonb_agg(public.wc91_who(b.user_id) order by b.created_at desc), '[]'::jsonb) from public.wc91_bans b where b.server_id = s.id) end)
  from public.wc91_servers s left join public.wc91_members me on me.server_id = s.id and me.user_id = auth.uid()
  where s.slug = p_slug and s.status = 'open' and auth.uid() is not null and not public.wc91_banned(auth.uid(), s.id);
$$;

create or replace function public.wc91_join(p_server uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if not p_on then
    if exists (select 1 from public.wc91_members where server_id = p_server and user_id = me and role = 'head') then raise exception 'You run this server. Ask staff to hand it to somebody first'; end if;
    -- Leaving doesn't get anybody out of a mute.
    if exists (select 1 from public.wc91_members where server_id = p_server and user_id = me and muted_until > now()) then raise exception 'You can leave once your mute is over'; end if;
    delete from public.wc91_members where server_id = p_server and user_id = me;
    return;
  end if;
  if not exists (select 1 from public.wc91_servers where id = p_server and status = 'open') or public.wc91_banned(me, p_server) then raise exception 'You can''t join this server'; end if;
  insert into public.wc91_members (server_id, user_id) values (p_server, me) on conflict do nothing;
end $$;

-- The newest 50, or the 50 before a time. Anybody signed in can read. Hidden: removed ones, paused accounts, and people you blocked or who blocked you.
create or replace function public.wc91_read(p_user uuid, p_channel uuid, p_before timestamptz) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid; mine int; result jsonb;
begin
  perform public.wc67_assert_user(p_user);
  select c.server_id into sid from public.wc91_channels c join public.wc91_servers s on s.id = c.server_id and s.status = 'open' where c.id = p_channel;
  if sid is null or public.wc91_banned(p_user, sid) then raise exception 'You can''t see this server'; end if;
  mine := public.wc91_rank(p_user, sid);
  if p_before is null then update public.wc91_members set seen_at = now() where server_id = sid and user_id = p_user and seen_at < now() - interval '20 seconds'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'at', g.created_at, 'by', public.wc91_who(g.user_id), 'body', g.body, 'photo', g.photo_path,
      'hearts', (select count(*) from public.wc91_hearts h where h.message_id = g.id), 'loved', exists (select 1 from public.wc91_hearts h where h.message_id = g.id and h.user_id = p_user),
      'mine', g.user_id = p_user, 'can_remove', g.user_id = p_user or (mine >= 2 and mine > public.wc91_rank(g.user_id, sid)),
      'reply', (select jsonb_build_object('username', u.username, 'body', case when r.removed then '' else left(r.body, 120) end, 'photo_only', not r.removed and btrim(r.body) = '') from public.wc91_messages r join public.profiles u on u.id = r.user_id where r.id = g.reply_to and not public.wc67_blocked(p_user, r.user_id))) order by g.created_at, g.id), '[]'::jsonb) into result
  from (select m.* from public.wc91_messages m join public.profiles u on u.id = m.user_id and not u.suspended
    where m.channel_id = p_channel and not m.removed and (p_before is null or m.created_at < p_before) and (m.user_id = p_user or not public.wc67_blocked(p_user, m.user_id))
    order by m.created_at desc, m.id desc limit 50) g;
  return result;
end $$;

-- Asked before the safety check, so nobody waits on a check for something they can't send.
create or replace function public.wc91_may_say(p_user uuid, p_channel uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid; m public.wc91_members;
begin
  perform public.wc67_assert_user(p_user);
  select c.server_id into sid from public.wc91_channels c join public.wc91_servers s on s.id = c.server_id and s.status = 'open' where c.id = p_channel;
  if sid is null or public.wc91_banned(p_user, sid) then raise exception 'You can''t post here'; end if;
  select * into m from public.wc91_members where server_id = sid and user_id = p_user;
  if not found then raise exception 'Join the server first'; end if;
  if m.muted_until > now() then raise exception 'You''re muted here right now'; end if;
  if (select count(*) from public.wc91_messages where user_id = p_user and created_at > now() - interval '1 minute') >= 15 then raise exception 'You''re going fast. Wait a few seconds'; end if;
end $$;

create or replace function public.wc91_say(p_user uuid, p_channel uuid, p_body text, p_path text, p_reply uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare made uuid;
begin
  perform public.wc91_may_say(p_user, p_channel);
  if p_path is null and (select kind from public.wc91_channels where id = p_channel) = 'photos' then raise exception 'This channel is for photos. Add one to post here'; end if;
  insert into public.wc91_messages (channel_id, user_id, body, photo_path, reply_to)
    values (p_channel, p_user, btrim(coalesce(p_body, '')), p_path, (select id from public.wc91_messages where id = p_reply and channel_id = p_channel and not removed)) returning id into made;
  return made;
end $$;
create or replace function public.wc91_photo_used(p_path text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc91_messages where photo_path = p_path);
$$;

create or replace function public.wc91_heart(p_message uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid; author uuid;
begin
  perform public.wc61_assert_active();
  select c.server_id, m.user_id into sid, author from public.wc91_messages m join public.wc91_channels c on c.id = m.channel_id where m.id = p_message and not m.removed;
  if sid is null or public.wc91_banned(auth.uid(), sid) or public.wc67_blocked(auth.uid(), author) then raise exception 'That message is gone'; end if;
  if p_on then insert into public.wc91_hearts (message_id, user_id) values (p_message, auth.uid()) on conflict do nothing;
  else delete from public.wc91_hearts where message_id = p_message and user_id = auth.uid(); end if;
end $$;

-- Takes a message down. Gives back the photo's path, so the app can delete the file too.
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
  else update public.wc91_messages set removed = true, photo_path = null, body = case when btrim(body) = '' then '(photo)' else body end where id = g.id; end if;
  return path;
end $$;

create or replace function public.wc91_report(p_message uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid; words text; place text;
begin
  perform public.wc61_assert_active();
  select m.user_id, m.body, s.name || ' #' || c.name into who, words, place from public.wc91_messages m join public.wc91_channels c on c.id = m.channel_id join public.wc91_servers s on s.id = c.server_id where m.id = p_message and not m.removed;
  if who is null or who = auth.uid() then raise exception 'That message is gone'; end if;
  insert into public.reports (reporter_id, profile_id, reason) values (auth.uid(), who, left('SERVER ' || place || ' "' || left(words, 280) || '": ' || btrim(p_reason), 500));
end $$;

-- Mute, kick, ban and mods. You can only do it to somebody below you, so staff can kick whoever runs a server, and nobody can kick the owner.
create or replace function public.wc91_act(p_server uuid, p_user uuid, p_act text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); mine int; theirs int; was text;
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc91_servers where id = p_server and status = 'open') then raise exception 'This server is gone'; end if;
  mine := public.wc91_rank(me, p_server); theirs := public.wc91_rank(p_user, p_server);
  if p_user = me or mine < 2 or mine <= theirs or (p_act in ('mod', 'unmod') and mine < 3) then raise exception 'You can''t do that'; end if;
  select role into was from public.wc91_members where server_id = p_server and user_id = p_user;
  if p_act = 'mute' then update public.wc91_members set muted_until = now() + interval '1 hour' where server_id = p_server and user_id = p_user;
  elsif p_act = 'unmute' then update public.wc91_members set muted_until = null where server_id = p_server and user_id = p_user;
  elsif p_act = 'mod' then update public.wc91_members set role = 'mod' where server_id = p_server and user_id = p_user and role = 'member';
  elsif p_act = 'unmod' then update public.wc91_members set role = 'member' where server_id = p_server and user_id = p_user and role = 'mod';
  elsif p_act = 'unban' then delete from public.wc91_bans where server_id = p_server and user_id = p_user;
  elsif p_act in ('kick', 'ban') then
    delete from public.wc91_members where server_id = p_server and user_id = p_user;
    if p_act = 'ban' then
      insert into public.wc91_bans (server_id, user_id) values (p_server, p_user) on conflict do nothing;
      update public.wc91_messages m set removed = true from public.wc91_channels c where c.id = m.channel_id and c.server_id = p_server and m.user_id = p_user and m.created_at > now() - interval '24 hours';
    end if;
    -- Somebody always runs it.
    if was = 'head' then
      insert into public.wc91_members (server_id, user_id, role) values (p_server, me, 'head') on conflict (server_id, user_id) do update set role = 'head';
      update public.wc91_servers set creator_id = me where id = p_server;
    end if;
  else raise exception 'You can''t do that'; end if;
end $$;

-- Staff make one straight away. Anybody else is asking for one.
create or replace function public.wc91_make(p_user uuid, p_name text, p_about text, p_rules text, p_color text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare base text; s text; n int := 1; staff boolean; made uuid;
begin
  perform public.wc67_assert_user(p_user);
  staff := public.wc91_rank(p_user, null) >= 4;
  if not staff and exists (select 1 from public.wc91_servers where creator_id = p_user and status = 'asked') then raise exception 'You already asked for a server. Wait for an answer first'; end if;
  if exists (select 1 from public.wc91_servers where lower(name) = lower(btrim(p_name)) and status <> 'closed') then raise exception 'There''s already a server called that'; end if;
  base := left(trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g')), 30);
  if char_length(base) < 2 then base := 'server'; end if;
  s := base;
  while exists (select 1 from public.wc91_servers where slug = s) loop n := n + 1; s := base || '-' || n; end loop;
  insert into public.wc91_servers (slug, name, about, rules, color, status, creator_id) values (s, btrim(p_name), btrim(coalesce(p_about, '')), btrim(coalesce(p_rules, '')), p_color, case when staff then 'open' else 'asked' end, p_user) returning id into made;
  insert into public.wc91_channels (server_id, name, kind, position) values (made, 'talk', 'talk', 0), (made, 'photos', 'photos', 1);
  if staff then insert into public.wc91_members (server_id, user_id, role) values (made, p_user, 'head'); return s; end if;
  return null;
end $$;
create or replace function public.wc91_decide(p_server uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.wc91_servers;
begin
  perform public.wc61_assert_active();
  select * into s from public.wc91_servers where id = p_server and status = 'asked' for update;
  if not found then return; end if;
  if public.wc91_rank(auth.uid(), null) < 4 and not (s.creator_id = auth.uid() and not p_yes) then raise exception 'Only staff can do that'; end if;
  if not p_yes then delete from public.wc91_servers where id = s.id; return; end if;
  update public.wc91_servers set status = 'open', created_at = now() where id = s.id;
  insert into public.wc91_members (server_id, user_id, role) values (s.id, coalesce(s.creator_id, auth.uid()), 'head') on conflict do nothing;
end $$;

create or replace function public.wc91_edit(p_user uuid, p_server uuid, p_name text, p_about text, p_rules text, p_color text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if public.wc91_rank(p_user, p_server) < 3 then raise exception 'Only whoever runs this server can change it'; end if;
  if exists (select 1 from public.wc91_servers where lower(name) = lower(btrim(p_name)) and status <> 'closed' and id <> p_server) then raise exception 'There''s already a server called that'; end if;
  update public.wc91_servers set name = btrim(p_name), about = btrim(p_about), rules = btrim(p_rules), color = p_color where id = p_server and status = 'open';
end $$;
create or replace function public.wc91_channel(p_user uuid, p_server uuid, p_name text, p_kind text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if public.wc91_rank(p_user, p_server) < 3 then raise exception 'Only whoever runs this server can change it'; end if;
  if (select count(*) from public.wc91_channels where server_id = p_server) >= 10 then raise exception 'A server can have 10 channels'; end if;
  insert into public.wc91_channels (server_id, name, kind, position) values (p_server, p_name, p_kind, (select coalesce(max(position), 0) + 1 from public.wc91_channels where server_id = p_server)) on conflict do nothing;
  if not found then raise exception 'There''s already a channel called that'; end if;
end $$;
-- Closing hides a server and keeps what was said, so nothing is lost by a wrong tap. Staff only.
create or replace function public.wc91_close(p_server uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if public.wc91_rank(auth.uid(), null) < 4 then raise exception 'Only staff can close a server'; end if;
  update public.wc91_servers set status = 'closed' where id = p_server;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc91\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('wc91_list', 'wc91_open', 'wc91_join', 'wc91_heart', 'wc91_report', 'wc91_act', 'wc91_decide', 'wc91_close') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

-- The first eight, run by the owner.
with first (slug, name, about, color, extra, kind) as (values
  ('archive', 'Archive', 'Old runway, rare pieces and grails. Show what you found, or ask what it is.', '#e8dcc4', 'finds', 'photos'),
  ('skate', 'Skate', 'Boards, spots, shoes and the fits that go with them.', '#8dff6e', 'spots', 'talk'),
  ('designer', 'Designer', 'The labels you love, the ones you''re saving for, and what''s worth it.', '#b9a0ff', 'grails', 'photos'),
  ('music', 'Music', 'Whatever you''re playing right now. Drop a Spotify or SoundCloud link.', '#45d8ff', 'songs', 'talk'),
  ('underground-music', 'Underground Music', 'Small artists and songs nobody''s heard yet. Put people on.', '#ff4d5e', 'songs', 'talk'),
  ('movies', 'Movies', 'What to watch, what to skip, and the best fits on screen.', '#ffd400', 'watching', 'talk'),
  ('retro-music', 'Retro Music', 'Old songs, tapes, vinyl and the looks from back then.', '#ff8a4c', 'songs', 'talk'),
  ('rave-music', 'Rave Music', 'Hard, fast and loud. Sets, songs and rave fits.', '#ff7ebd', 'songs', 'talk')),
boss as (select r.user_id from public.wc3_roles r join public.profiles u on u.id = r.user_id where r.role = 'owner' limit 1),
made as (insert into public.wc91_servers (slug, name, about, rules, color, creator_id)
  select f.slug, f.name, f.about, 'Be kind. Keep it about the topic. No selling, no spam, and don''t post other people without asking.', f.color, b.user_id from first f cross join boss b on conflict (slug) do nothing returning id, slug, creator_id),
heads as (insert into public.wc91_members (server_id, user_id, role) select id, creator_id, 'head' from made)
insert into public.wc91_channels (server_id, name, kind, position)
  select m.id, c.name, c.kind, c.position from made m join first f on f.slug = m.slug cross join lateral (values ('talk', 'talk', 0), (f.extra, f.kind, 1), ('photos', 'photos', 2)) c (name, kind, position);
