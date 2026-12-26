-- Covers for servers, and more kinds of parts than talking and photos: songs, polls, ranked lists, plans and news.
-- Run after servers.sql, backstage.sql and looks-and-drops.sql. Safe to run twice, and the app from before this keeps working on it.
-- Everything in a part is still a message, so blocking, reporting, mutes, bans and server battles work the same everywhere.

alter table public.wc91_servers add column if not exists cover_path text unique;
-- Whether members can add parts too, or only whoever runs it.
alter table public.wc91_servers add column if not exists members_add boolean not null default true;
alter table public.wc91_channels add column if not exists made_by uuid references public.profiles(id) on delete set null;
-- Taking a part down hides it and keeps what was said, like closing a server does.
alter table public.wc91_channels add column if not exists gone boolean not null default false;
create index if not exists wc91_channels_made_by on public.wc91_channels (made_by) where made_by is not null;
alter table public.wc91_channels drop constraint if exists wc91_channels_kind_check;
alter table public.wc91_channels add constraint wc91_channels_kind_check check (kind in ('talk', 'photos', 'songs', 'polls', 'list', 'plans', 'news'));
-- When a plan is happening.
alter table public.wc91_messages add column if not exists happens_at timestamptz;

create table if not exists public.wc104_options (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.wc91_messages(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  position int not null,
  unique (message_id, position)
);
create table if not exists public.wc104_votes (
  message_id uuid not null references public.wc91_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_id uuid not null references public.wc104_options(id) on delete cascade,
  primary key (message_id, user_id)
);
create index if not exists wc104_votes_option on public.wc104_votes (option_id);
create index if not exists wc104_votes_user on public.wc104_votes (user_id);
do $$ declare t text; begin
  foreach t in array array['wc104_options', 'wc104_votes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- A cover counts as used too, so a failed upload can never delete one.
create or replace function public.wc91_photo_used(p_path text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc91_messages where photo_path = p_path) or exists (select 1 from public.wc91_servers where cover_path = p_path);
$$;

-- Who may add a part: whoever runs it and staff always, and joined members while that's switched on.
create or replace function public.wc104_may_add(p_user uuid, p_server uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc91_rank(p_user, p_server) >= 3 or exists (select 1 from public.wc91_servers s join public.wc91_members m on m.server_id = s.id and m.user_id = p_user
    where s.id = p_server and s.members_add and (m.muted_until is null or m.muted_until <= now()));
$$;

-- Same as in servers.sql, plus parts that were taken down, what you can add, and who made each part.
create or replace function public.wc91_open(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'about', s.about, 'rules', s.rules, 'color', s.color,
    'rank', public.wc91_rank(auth.uid(), s.id), 'joined', me.user_id is not null, 'muted_until', case when me.muted_until > now() then me.muted_until end,
    'members_add', s.members_add, 'can_add', public.wc104_may_add(auth.uid(), s.id),
    'members', (select count(*) from public.wc91_members x where x.server_id = s.id),
    'channels', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind, 'mine', c.made_by is not distinct from auth.uid()) order by c.position, c.name), '[]'::jsonb) from public.wc91_channels c where c.server_id = s.id and not c.gone),
    'people', (select coalesce(jsonb_agg(public.wc91_who(q.user_id) || jsonb_build_object('role', q.role, 'rank', public.wc91_rank(q.user_id, s.id), 'muted', coalesce(q.muted_until > now(), false)) order by array_position(array['head', 'mod', 'member'], q.role), q.joined_at), '[]'::jsonb)
      from (select x.* from public.wc91_members x join public.profiles u on u.id = x.user_id and not u.suspended where x.server_id = s.id and not public.wc67_blocked(auth.uid(), x.user_id) order by array_position(array['head', 'mod', 'member'], x.role), x.joined_at limit 200) q),
    'banned', case when public.wc91_rank(auth.uid(), s.id) >= 2 then (select coalesce(jsonb_agg(public.wc91_who(b.user_id) order by b.created_at desc), '[]'::jsonb) from public.wc91_bans b where b.server_id = s.id) end)
  from public.wc91_servers s left join public.wc91_members me on me.server_id = s.id and me.user_id = auth.uid()
  where s.slug = p_slug and s.status = 'open' and auth.uid() is not null and not public.wc91_banned(auth.uid(), s.id);
$$;

-- What's in a part, as one person sees it. A list gives its most liked, plans give what's coming up, and the rest give the newest, or the ones before a time.
create or replace function public.wc104_items(p_user uuid, p_channel uuid, p_before timestamptz, p_most int) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'at', g.created_at, 'by', public.wc91_who(g.user_id), 'body', g.body, 'photo', g.photo_path, 'when', g.happens_at,
      'hearts', g.hearts, 'loved', exists (select 1 from public.wc91_hearts h where h.message_id = g.id and h.user_id = p_user),
      'mine', g.user_id = p_user, 'can_remove', g.user_id = p_user or (g.rank >= 2 and g.rank > public.wc91_rank(g.user_id, g.server_id)),
      'options', case when g.kind = 'polls' then (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'votes', (select count(*) from public.wc104_votes v where v.option_id = o.id), 'mine', exists (select 1 from public.wc104_votes v where v.option_id = o.id and v.user_id = p_user)) order by o.position) from public.wc104_options o where o.message_id = g.id) end,
      'reply', (select jsonb_build_object('username', u.username, 'body', case when r.removed then '' else left(r.body, 120) end, 'photo_only', not r.removed and btrim(r.body) = '') from public.wc91_messages r join public.profiles u on u.id = r.user_id where r.id = g.reply_to and not public.wc67_blocked(p_user, r.user_id))) order by g.created_at, g.id), '[]'::jsonb)
  from (select q.* from (select m.*, c.kind, c.server_id, public.wc91_rank(p_user, c.server_id) as rank, (select count(*) from public.wc91_hearts h where h.message_id = m.id) as hearts
      from public.wc91_messages m join public.wc91_channels c on c.id = m.channel_id join public.profiles u on u.id = m.user_id and not u.suspended
      where m.channel_id = p_channel and not m.removed and (p_before is null or m.created_at < p_before) and (m.user_id = p_user or not public.wc67_blocked(p_user, m.user_id))
        and (c.kind <> 'plans' or m.happens_at > now() - interval '6 hours')) q
    order by case when q.kind = 'list' then q.hearts end desc nulls last, case when q.kind = 'plans' then q.happens_at end, q.created_at desc, q.id desc limit p_most) g;
$$;
create or replace function public.wc91_read(p_user uuid, p_channel uuid, p_before timestamptz) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid;
begin
  perform public.wc67_assert_user(p_user);
  select c.server_id into sid from public.wc91_channels c join public.wc91_servers s on s.id = c.server_id and s.status = 'open' where c.id = p_channel and not c.gone;
  if sid is null or public.wc91_banned(p_user, sid) then raise exception 'You can''t see this server'; end if;
  if p_before is null then update public.wc91_members set seen_at = now() where server_id = sid and user_id = p_user and seen_at < now() - interval '20 seconds'; end if;
  return public.wc104_items(p_user, p_channel, p_before, 50);
end $$;
-- The front of a server: a few things from every part.
create or replace function public.wc104_home(p_user uuid, p_server uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if not exists (select 1 from public.wc91_servers where id = p_server and status = 'open') or public.wc91_banned(p_user, p_server) then raise exception 'You can''t see this server'; end if;
  update public.wc91_members set seen_at = now() where server_id = p_server and user_id = p_user and seen_at < now() - interval '20 seconds';
  return (select coalesce(jsonb_object_agg(c.id, public.wc104_items(p_user, c.id, null, case c.kind when 'photos' then 5 when 'polls' then 1 when 'news' then 1 when 'songs' then 2 else 3 end)), '{}'::jsonb) from public.wc91_channels c where c.server_id = p_server and not c.gone);
end $$;

-- Same as in servers.sql, plus parts that were taken down and news.
create or replace function public.wc91_may_say(p_user uuid, p_channel uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid; what text; m public.wc91_members;
begin
  perform public.wc67_assert_user(p_user);
  select c.server_id, c.kind into sid, what from public.wc91_channels c join public.wc91_servers s on s.id = c.server_id and s.status = 'open' where c.id = p_channel and not c.gone;
  if sid is null or public.wc91_banned(p_user, sid) then raise exception 'You can''t post here'; end if;
  select * into m from public.wc91_members where server_id = sid and user_id = p_user;
  if not found then raise exception 'Join the server first'; end if;
  if m.muted_until > now() then raise exception 'You''re muted here right now'; end if;
  if what = 'news' and public.wc91_rank(p_user, sid) < 2 then raise exception 'Only mods post news'; end if;
  if (select count(*) from public.wc91_messages where user_id = p_user and created_at > now() - interval '1 minute') >= 15 then raise exception 'You''re going fast. Wait a few seconds'; end if;
end $$;

-- Every way of posting ends here, so each kind of part only ever holds its own thing.
create or replace function public.wc104_say(p_user uuid, p_channel uuid, p_body text, p_path text, p_reply uuid, p_options text[], p_when timestamptz) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare made uuid; what text; words text := btrim(coalesce(p_body, '')); picks text[];
begin
  perform public.wc91_may_say(p_user, p_channel);
  select kind into what from public.wc91_channels where id = p_channel;
  if what = 'photos' and p_path is null then raise exception 'This channel is for photos. Add one to post here'; end if;
  if what = 'songs' and words !~* 'https://([a-z]+\.)?(soundcloud\.com|spotify\.com|spotify\.link)/' then raise exception 'Add a Spotify or SoundCloud link to post here'; end if;
  if what in ('polls', 'list', 'plans') then
    if words = '' then raise exception 'Write something first'; end if;
    if p_path is not null then raise exception 'Photos don''t go in this one'; end if;
    if char_length(words) > (case what when 'list' then 80 else 200 end) then raise exception 'That''s too long'; end if;
  end if;
  if what = 'polls' then
    select array_agg(btrim(o) order by n) into picks from unnest(p_options) with ordinality t (o, n) where btrim(o) <> '';
    if coalesce(cardinality(picks), 0) not between 2 and 4 then raise exception 'A poll needs 2 to 4 answers'; end if;
    if (select count(distinct lower(o)) from unnest(picks) o) < cardinality(picks) then raise exception 'Two of the answers are the same'; end if;
    if exists (select 1 from unnest(picks) o where char_length(o) > 60) then raise exception 'That''s too long'; end if;
  end if;
  if what = 'list' and exists (select 1 from public.wc91_messages where channel_id = p_channel and not removed and lower(body) = lower(words)) then raise exception 'That''s already on the list. Vote it up'; end if;
  if what = 'plans' and (p_when is null or p_when < now() or p_when > now() + interval '1 year') then raise exception 'Pick a time in the next year'; end if;
  insert into public.wc91_messages (channel_id, user_id, body, photo_path, reply_to, happens_at)
    values (p_channel, p_user, words, p_path, case when what in ('talk', 'photos', 'songs', 'news') then (select id from public.wc91_messages where id = p_reply and channel_id = p_channel and not removed) end, case when what = 'plans' then p_when end) returning id into made;
  if what = 'polls' then insert into public.wc104_options (message_id, label, position) select made, o, n from unnest(picks) with ordinality t (o, n); end if;
  return made;
end $$;
create or replace function public.wc91_say(p_user uuid, p_channel uuid, p_body text, p_path text, p_reply uuid) returns uuid
language sql security definer set search_path = public, pg_temp as $$
  select public.wc104_say(p_user, p_channel, p_body, p_path, p_reply, null, null);
$$;

-- One vote each. Tapping another answer moves it, and tapping yours again takes it back.
create or replace function public.wc104_vote(p_option uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); mid uuid; sid uuid; author uuid;
begin
  perform public.wc61_assert_active();
  select m.id, c.server_id, m.user_id into mid, sid, author from public.wc104_options o join public.wc91_messages m on m.id = o.message_id and not m.removed join public.wc91_channels c on c.id = m.channel_id and not c.gone join public.wc91_servers s on s.id = c.server_id and s.status = 'open' where o.id = p_option;
  if sid is null or public.wc91_banned(me, sid) or public.wc67_blocked(me, author) then raise exception 'That poll is gone'; end if;
  if not exists (select 1 from public.wc91_members where server_id = sid and user_id = me) then raise exception 'Join the server first'; end if;
  delete from public.wc104_votes where message_id = mid and user_id = me and option_id = p_option;
  if found then return; end if;
  insert into public.wc104_votes (message_id, user_id, option_id) values (mid, me, p_option) on conflict (message_id, user_id) do update set option_id = excluded.option_id;
end $$;

-- Same name as before, with the new kinds and members adding their own. A member can have 2 up at once, and the last places are kept for whoever runs it.
create or replace function public.wc91_channel(p_user uuid, p_server uuid, p_name text, p_kind text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare runs boolean; up int;
begin
  perform public.wc67_assert_user(p_user);
  -- One at a time, so two people can't both take the last place.
  perform 1 from public.wc91_servers where id = p_server and status = 'open' for update;
  if not found or public.wc91_banned(p_user, p_server) then raise exception 'This server is gone'; end if;
  runs := public.wc91_rank(p_user, p_server) >= 3;
  if not public.wc104_may_add(p_user, p_server) then raise exception 'Only whoever runs this server can change it'; end if;
  select count(*) into up from public.wc91_channels where server_id = p_server and not gone;
  if up >= 14 or (not runs and up >= 11) then raise exception 'This server is full. Something has to come down first'; end if;
  if not runs and p_kind = 'news' then raise exception 'Only whoever runs this server can add news'; end if;
  if not runs and (select count(*) from public.wc91_channels where server_id = p_server and not gone and made_by = p_user) >= 2 then raise exception 'You can have 2 parts up at once. Take one down first'; end if;
  insert into public.wc91_channels (server_id, name, kind, position, made_by) values (p_server, p_name, p_kind, (select coalesce(max(position), 0) + 1 from public.wc91_channels where server_id = p_server), p_user) on conflict do nothing;
  if not found then raise exception 'There''s already a part called that'; end if;
end $$;
create or replace function public.wc104_drop(p_channel uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.wc91_channels;
begin
  perform public.wc61_assert_active();
  select * into c from public.wc91_channels where id = p_channel and not gone;
  if not found then return; end if;
  perform 1 from public.wc91_servers where id = c.server_id for update;
  if public.wc91_rank(auth.uid(), c.server_id) < 3 and not (c.made_by is not distinct from auth.uid() and public.wc104_may_add(auth.uid(), c.server_id)) then raise exception 'You can''t do that'; end if;
  if (select count(*) from public.wc91_channels where server_id = c.server_id and not gone) < 2 then raise exception 'A server needs at least one part'; end if;
  -- The name is given back, so somebody can use it again.
  update public.wc91_channels set gone = true, name = 'gone-' || left(replace(id::text, '-', ''), 15) where id = c.id;
end $$;
-- One place earlier.
create or replace function public.wc104_up(p_channel uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid;
begin
  perform public.wc61_assert_active();
  select server_id into sid from public.wc91_channels where id = p_channel and not gone;
  if sid is null or public.wc91_rank(auth.uid(), sid) < 3 then raise exception 'You can''t do that'; end if;
  perform 1 from public.wc91_servers where id = sid for update;
  with line as (select id, row_number() over (order by position, name) * 2 as n from public.wc91_channels where server_id = sid and not gone)
  update public.wc91_channels c set position = line.n - case when c.id = p_channel then 3 else 0 end from line where line.id = c.id;
end $$;
create or replace function public.wc104_let(p_server uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if public.wc91_rank(auth.uid(), p_server) < 3 then raise exception 'Only whoever runs this server can change it'; end if;
  update public.wc91_servers set members_add = p_on where id = p_server;
end $$;

create or replace function public.wc104_may_run(p_user uuid, p_server uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if public.wc91_rank(p_user, p_server) < 3 or not exists (select 1 from public.wc91_servers where id = p_server and status = 'open') then raise exception 'Only whoever runs this server can change it'; end if;
end $$;
-- Puts a checked cover up, or takes it down. Gives back the old one's path, so the app can delete the file.
create or replace function public.wc104_cover(p_user uuid, p_server uuid, p_path text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare old text;
begin
  perform public.wc104_may_run(p_user, p_server);
  select cover_path into old from public.wc91_servers where id = p_server for update;
  update public.wc91_servers set cover_path = p_path where id = p_server;
  return old;
end $$;
create or replace function public.wc104_covers(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  return (select coalesce(jsonb_object_agg(id, cover_path), '{}'::jsonb) from public.wc91_servers where status = 'open' and cover_path is not null and not public.wc91_banned(p_user, id));
end $$;

-- "create or replace" keeps the grants on the wc91_ functions from servers.sql.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc104\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('wc104_vote', 'wc104_drop', 'wc104_up', 'wc104_let') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
