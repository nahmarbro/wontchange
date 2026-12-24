-- Events in servers: whoever runs a server, or its mods, plans a live or a listening party, and members can ask for a reminder.
-- Run after servers.sql, together.sql and backstage.sql. Titles are safety-checked by server-events.functions.ts, the only thing that can add one.

create table if not exists public.wc95_events (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.wc91_servers(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  kind text not null check (kind in ('live', 'party')),
  song text check (song is null or char_length(song) <= 300),
  starts_at timestamptz not null,
  told boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists wc95_events_server on public.wc95_events (server_id, starts_at);
create index if not exists wc95_events_host on public.wc95_events (host_id);
create index if not exists wc95_events_due on public.wc95_events (starts_at) where not told;
create table if not exists public.wc95_event_people (
  event_id uuid not null references public.wc95_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (event_id, user_id)
);
create index if not exists wc95_event_people_user on public.wc95_event_people (user_id);
alter table public.wc95_events enable row level security;
alter table public.wc95_event_people enable row level security;
revoke all on public.wc95_events, public.wc95_event_people from public, anon, authenticated;
grant all on public.wc95_events, public.wc95_event_people to service_role;

alter table public.wc61_notifications drop constraint if exists wc61_notifications_kind_check;
alter table public.wc61_notifications add constraint wc61_notifications_kind_check check (kind in ('comment', 'follow', 'like', 'message', 'group_invite', 'live', 'plan', 'guestbook', 'letter', 'capsule', 'chain', 'invite', 'circle_ask', 'circle_yes', 'joined', 'spotlight', 'server_event'));

-- What's coming up, and what started in the last two hours.
create or replace function public.wc95_events_list(p_server uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind, 'song', e.song, 'starts_at', e.starts_at, 'host', public.wc91_who(e.host_id),
      'going', (select count(*) from public.wc95_event_people x join public.profiles p on p.id = x.user_id and not p.suspended where x.event_id = e.id),
      'joined', exists (select 1 from public.wc95_event_people x where x.event_id = e.id and x.user_id = auth.uid()),
      'mine', e.host_id = auth.uid(),
      'can_cancel', e.host_id = auth.uid() or (public.wc91_rank(auth.uid(), p_server) >= 2 and public.wc91_rank(auth.uid(), p_server) > public.wc91_rank(e.host_id, p_server))) order by e.starts_at), '[]'::jsonb)
  from public.wc95_events e join public.wc91_servers s on s.id = e.server_id and s.status = 'open' join public.profiles u on u.id = e.host_id and not u.suspended
  where e.server_id = p_server and auth.uid() is not null and e.starts_at > now() - interval '2 hours'
    and not public.wc91_banned(auth.uid(), p_server) and (e.host_id = auth.uid() or not public.wc67_blocked(auth.uid(), e.host_id));
$$;

-- Asked before the safety check too, so nobody waits on a check for something they can't plan.
create or replace function public.wc95_may_plan(p_user uuid, p_server uuid, p_at timestamptz) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if not exists (select 1 from public.wc91_servers where id = p_server and status = 'open') then raise exception 'This server is gone'; end if;
  if not exists (select 1 from public.wc91_members where server_id = p_server and user_id = p_user) then raise exception 'Join the server first'; end if;
  if public.wc91_rank(p_user, p_server) < 2 then raise exception 'Only whoever runs this server and its mods can plan events'; end if;
  if p_at is null or p_at < now() or p_at > now() + interval '60 days' then raise exception 'Pick a time in the next 60 days'; end if;
  if (select count(*) from public.wc95_events where server_id = p_server and starts_at > now()) >= 5 then raise exception 'A server can have 5 events coming up. Cancel one first'; end if;
end $$;
create or replace function public.wc95_event_add(p_user uuid, p_server uuid, p_title text, p_kind text, p_song text, p_at timestamptz) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare made uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('wc95:' || p_server, 0));
  perform public.wc95_may_plan(p_user, p_server, p_at);
  insert into public.wc95_events (server_id, host_id, title, kind, song, starts_at) values (p_server, p_user, btrim(p_title), p_kind, case when p_kind = 'party' then p_song end, p_at) returning id into made;
  return made;
end $$;

create or replace function public.wc95_event_join(p_event uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); e public.wc95_events;
begin
  perform public.wc61_assert_active();
  if not p_on then delete from public.wc95_event_people where event_id = p_event and user_id = me; return; end if;
  select x.* into e from public.wc95_events x join public.wc91_servers s on s.id = x.server_id and s.status = 'open' where x.id = p_event and x.starts_at > now();
  if not found or e.host_id = me or public.wc91_banned(me, e.server_id) or public.wc67_blocked(me, e.host_id) then raise exception 'That event isn''t planned anymore'; end if;
  if not exists (select 1 from public.wc91_members where server_id = e.server_id and user_id = me) then raise exception 'Join the server first'; end if;
  insert into public.wc95_event_people (event_id, user_id) values (p_event, me) on conflict do nothing;
end $$;

create or replace function public.wc95_event_cancel(p_event uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); e public.wc95_events; mine int;
begin
  perform public.wc61_assert_active();
  select * into e from public.wc95_events where id = p_event;
  if not found then return; end if;
  mine := public.wc91_rank(me, e.server_id);
  if e.host_id <> me and not (mine >= 2 and mine > public.wc91_rank(e.host_id, e.server_id)) then raise exception 'You can''t cancel that'; end if;
  delete from public.wc95_events where id = p_event;
end $$;

-- Leaving, or being kicked or banned, takes your events and reminders in that server with you.
create or replace function public.wc95_left() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.wc95_events where server_id = old.server_id and host_id = old.user_id and starts_at > now();
  delete from public.wc95_event_people x using public.wc95_events e where e.id = x.event_id and e.server_id = old.server_id and x.user_id = old.user_id;
  return old;
end $$;
drop trigger if exists wc95_left on public.wc91_members;
create trigger wc95_left after delete on public.wc91_members for each row execute function public.wc95_left();

-- Runs every minute. Anything more than half an hour late is skipped instead of sent.
create or replace function public.wc95_tick() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e record; s public.wc91_servers;
begin
  for e in update public.wc95_events set told = true where not told and starts_at <= now() returning * loop
    select * into s from public.wc91_servers where id = e.server_id and status = 'open';
    if not found or e.starts_at < now() - interval '30 minutes' or not exists (select 1 from public.profiles where id = e.host_id and not suspended) then continue; end if;
    perform public.wc72_note(coalesce((select array_agg(x.user_id) from public.wc95_event_people x join public.profiles u on u.id = x.user_id and not u.suspended where x.event_id = e.id and not public.wc67_blocked(x.user_id, e.host_id)), '{}') || e.host_id,
      e.host_id, 'server_event', e.id::text, 'It''s time in ' || s.name || ': ' || e.title, '/servers/' || s.slug);
  end loop;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('wc95_events_list', 'wc95_may_plan', 'wc95_event_add', 'wc95_event_join', 'wc95_event_cancel', 'wc95_left', 'wc95_tick') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('wc95_events_list', 'wc95_event_join', 'wc95_event_cancel') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('wc95-tick', '* * * * *', 'select public.wc95_tick()'); end if;
end $$;
