-- The radio bot: one song list per live, a DJ, and a booth for the owner and each co-owner.
-- Additive only: 4 new tables and new functions. Nothing that's already there is changed.
-- Phones play the songs themselves. The database only says which song is on and when it started.
create table if not exists public.wc95_radio (
  live_id uuid primary key references public.wc70_lives(id) on delete cascade,
  is_on boolean not null default false,
  who text not null default 'everyone' check (who in ('everyone', 'panel', 'dj')),
  dj_id uuid references public.profiles(id) on delete set null,
  volume int not null default 60 check (volume between 0 and 100),
  duck boolean not null default true,       -- quieter while people talk
  vote_skip boolean not null default true,
  song_limit int default 2 check (song_limit between 1 and 20), -- songs waiting per person. Null means no limit
  hidden boolean not null default false,    -- guess the song
  air_ok boolean not null default true,     -- whether the owner's radio may play here
  aux uuid references public.profiles(id) on delete set null, -- the owner or a co-owner has the aux: only they run the radio
  light text check (light ~ '^#[0-9a-f]{6}$'),
  song_id uuid,
  started_at timestamptz,
  paused_at timestamptz
);
create index if not exists wc95_radio_dj on public.wc95_radio (dj_id);
create index if not exists wc95_radio_aux on public.wc95_radio (aux);
create table if not exists public.wc95_songs (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  added_by uuid not null references public.profiles(id) on delete cascade,
  source text not null check (source in ('youtube', 'soundcloud', 'spotify', 'library')),
  ref text not null check (char_length(ref) between 1 and 400), -- YouTube's id, the song's address, or the file in the music library
  title text not null check (char_length(title) between 1 and 200),
  artist text not null default '' check (char_length(artist) <= 200),
  cover text check (char_length(cover) <= 500),
  state text not null default 'waiting' check (state in ('waiting', 'playing', 'done')),
  created_at timestamptz not null default now()
);
create index if not exists wc95_songs_live on public.wc95_songs (live_id, state, created_at);
create index if not exists wc95_songs_by on public.wc95_songs (added_by);
create table if not exists public.wc95_taps (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.wc95_songs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('up', 'skip', 'end')),
  unique (song_id, user_id, kind)
);
create index if not exists wc95_taps_user on public.wc95_taps (user_id);
-- One row at most: whose radio every live is hearing.
create table if not exists public.wc95_air (
  one boolean primary key default true check (one),
  user_id uuid not null references public.profiles(id) on delete cascade,
  live_id uuid not null references public.wc70_lives(id) on delete cascade
);
create index if not exists wc95_air_user on public.wc95_air (user_id);
create index if not exists wc95_air_live on public.wc95_air (live_id);

create or replace function public.wc95_in(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user and role <> 'removed' and beat_at > now() - interval '45 seconds');
$$;
-- The aux goes back to the host once whoever took it has left.
create or replace function public.wc95_aux(p_live uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select r.aux from public.wc95_radio r where r.live_id = p_live and r.aux is not null and public.wc70_is_owner(r.aux) and public.wc95_in(r.aux, p_live);
$$;
create or replace function public.wc95_runs(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.wc70_can_talk(p_user, p_live) and case when public.wc95_aux(p_live) is not null then public.wc95_aux(p_live) = p_user or public.wc82_is_top(p_user)
    else public.wc70_is_owner(p_user) or exists (select 1 from public.wc70_lives where id = p_live and host_id = p_user)
      or exists (select 1 from public.wc95_radio where live_id = p_live and dj_id = p_user) end, false);
$$;
create or replace function public.wc95_may_add(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc95_runs(p_user, p_live) or (public.wc70_can_talk(p_user, p_live) and exists (select 1 from public.wc95_radio r where r.live_id = p_live
    and (r.who = 'everyone' or (r.who = 'panel' and exists (select 1 from public.wc70_people x where x.live_id = p_live and x.user_id = p_user and x.role = 'stage')))));
$$;
-- The live whose radio plays in this one: its own, or the owner's while they're playing to every live.
create or replace function public.wc95_station(p_live uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select a.live_id from public.wc95_air a join public.wc70_lives l on l.id = a.live_id and l.ended_at is null join public.wc95_radio r on r.live_id = a.live_id and r.is_on
    where a.live_id <> p_live and public.wc70_is_owner(a.user_id) and public.wc95_in(a.user_id, a.live_id)
      and coalesce((select mine.air_ok from public.wc95_radio mine where mine.live_id = p_live), true)), p_live);
$$;

-- Finishes the song that's on and starts the one with the most votes. The caller holds the lock on the radio.
create or replace function public.wc95_next(p_live uuid, p_song uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare pick uuid;
begin
  update public.wc95_songs set state = 'done' where live_id = p_live and state = 'playing';
  select s.id into pick from public.wc95_songs s where s.live_id = p_live and s.state = 'waiting' and (p_song is null or s.id = p_song)
    order by (select count(*) from public.wc95_taps t where t.song_id = s.id and t.kind = 'up') desc, s.created_at, s.id limit 1;
  update public.wc95_songs set state = 'playing' where id = pick;
  -- A moment's head start, so phones can load it before it begins.
  update public.wc95_radio set song_id = pick, started_at = case when pick is not null then clock_timestamp() + interval '2 seconds' end, paused_at = null where live_id = p_live;
end $$;

-- Everything the radio needs on screen.
create or replace function public.wc95_see(p_live uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); st uuid; r public.wc95_radio; mine public.wc95_radio; aired boolean; runs boolean; may_add boolean; lead boolean; result jsonb;
begin
  if not public.wc70_can_watch(me, p_live) then return null; end if;
  st := public.wc95_station(p_live); aired := st <> p_live;
  select * into r from public.wc95_radio where live_id = st;
  select * into mine from public.wc95_radio where live_id = p_live;
  runs := public.wc95_runs(me, p_live); lead := public.wc70_is_owner(me) or exists (select 1 from public.wc70_lives where id = p_live and host_id = me);
  may_add := not aired and public.wc95_may_add(me, p_live);
  select jsonb_build_object(
    'on', coalesce(r.is_on, false), 'now', (extract(epoch from clock_timestamp()) * 1000)::bigint,
    'air', case when aired then (select u.username from public.wc95_air a join public.profiles u on u.id = a.user_id) end,
    'on_air', exists (select 1 from public.wc95_air a where a.live_id = p_live and public.wc95_in(a.user_id, p_live)),
    'runs', runs, 'lead', lead, 'booth', public.wc70_is_owner(me), 'can_add', may_add and coalesce(r.is_on, false),
    'aux', (select jsonb_build_object('id', u.id, 'username', u.username) from public.profiles u where u.id = public.wc95_aux(p_live)),
    'dj', (select jsonb_build_object('id', u.id, 'username', u.username) from public.profiles u where u.id = mine.dj_id),
    'who', coalesce(mine.who, 'everyone'), 'limit', case when mine.live_id is null then 2 else mine.song_limit end, 'volume', coalesce(r.volume, 60), 'duck', coalesce(r.duck, true),
    'vote_skip', coalesce(r.vote_skip, true), 'hidden', coalesce(r.hidden, false), 'air_ok', coalesce(mine.air_ok, true), 'light', r.light,
    'song', (select jsonb_build_object('id', s.id, 'source', s.source, 'ref', s.ref, 'title', case when r.hidden and not runs then null else s.title end, 'artist', case when r.hidden and not runs then null else s.artist end,
        'cover', case when r.hidden and not runs then null else s.cover end, 'by', (select u.username from public.profiles u where u.id = s.added_by and not public.wc67_blocked(me, u.id)),
        'started_at', (extract(epoch from r.started_at) * 1000)::bigint, 'paused_at', (extract(epoch from r.paused_at) * 1000)::bigint,
        'skips', (select count(*) from public.wc95_taps t where t.song_id = s.id and t.kind = 'skip'), 'my_skip', exists (select 1 from public.wc95_taps t where t.song_id = s.id and t.kind = 'skip' and t.user_id = me))
      from public.wc95_songs s where s.id = r.song_id and r.is_on),
    'queue', case when aired then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'source', q.source, 'title', q.title, 'artist', q.artist, 'cover', q.cover, 'mine', q.added_by = me,
        'by', (select u.username from public.profiles u where u.id = q.added_by and not public.wc67_blocked(me, u.id)), 'votes', q.votes,
        'voted', exists (select 1 from public.wc95_taps t where t.song_id = q.id and t.kind = 'up' and t.user_id = me)) order by q.votes desc, q.created_at, q.id)
      from (select s.*, (select count(*) from public.wc95_taps t where t.song_id = s.id and t.kind = 'up') as votes from public.wc95_songs s where s.live_id = p_live and s.state = 'waiting') q), '[]'::jsonb) end
  ) into result;
  return result;
end $$;

-- Locks the radio, making it first if this live hasn't had one.
create or replace function public.wc95_hold(p_live uuid) returns public.wc95_radio
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.wc95_radio;
begin
  insert into public.wc95_radio (live_id) values (p_live) on conflict do nothing;
  select * into r from public.wc95_radio where live_id = p_live for update;
  return r;
end $$;

-- Called by the app's server, after it has looked the song up and checked its title.
create or replace function public.wc95_add(p_user uuid, p_live uuid, p_source text, p_ref text, p_title text, p_artist text, p_cover text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.wc95_radio; made uuid; t record; runs boolean;
begin
  perform public.wc67_assert_user(p_user);
  if not public.wc70_can_talk(p_user, p_live) then raise exception 'You can''t add songs in this one'; end if;
  r := public.wc95_hold(p_live); runs := public.wc95_runs(p_user, p_live);
  if not r.is_on then raise exception 'The radio is off'; end if;
  if not public.wc95_may_add(p_user, p_live) then raise exception '%', case when r.who = 'panel' then 'Only people on the panel can add songs' else 'Only the DJ can add songs right now' end; end if;
  if not runs and (select count(*) from public.wc95_songs where live_id = p_live and added_by = p_user and state = 'waiting') >= r.song_limit then raise exception 'You already have % waiting', case when r.song_limit = 1 then 'a song' else r.song_limit || ' songs' end; end if;
  if (select count(*) from public.wc95_songs where live_id = p_live and state = 'waiting') >= 50 then raise exception 'The list is full. Let some songs play first'; end if;
  if p_source = 'library' then
    select k.title, k.artist, k.storage_path into t from public.wc3_tracks k where k.id = p_ref::uuid;
    if not found then raise exception 'That song is gone'; end if;
    p_ref := t.storage_path; p_title := t.title; p_artist := t.artist;
  end if;
  if exists (select 1 from public.wc95_songs where live_id = p_live and source = p_source and ref = p_ref and state in ('waiting', 'playing')) then raise exception 'That song is already on the list'; end if;
  insert into public.wc95_songs (live_id, added_by, source, ref, title, artist, cover) values (p_live, p_user, p_source, p_ref, left(btrim(p_title), 200), left(btrim(coalesce(p_artist, '')), 200), p_cover) returning id into made;
  if r.song_id is null then perform public.wc95_next(p_live); end if;
  return made;
end $$;

-- on, off, pause, resume, restart, skip, or play a song from the list next.
create or replace function public.wc95_do(p_live uuid, p_do text, p_song uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.wc95_radio;
begin
  perform public.wc61_assert_active();
  if not public.wc95_runs(auth.uid(), p_live) then raise exception '%', case when public.wc95_aux(p_live) is not null then 'Somebody who runs the app has the aux right now' else 'Only the host or the DJ can do that' end; end if;
  r := public.wc95_hold(p_live);
  if p_do = 'on' then
    update public.wc95_radio set is_on = true where live_id = p_live;
    if r.song_id is null then perform public.wc95_next(p_live); end if;
  elsif p_do = 'off' then
    update public.wc95_songs set state = 'done' where live_id = p_live and state = 'playing';
    update public.wc95_radio set is_on = false, song_id = null, started_at = null, paused_at = null where live_id = p_live;
    delete from public.wc95_air where live_id = p_live;
  elsif p_do = 'pause' then update public.wc95_radio set paused_at = now() where live_id = p_live and song_id is not null and paused_at is null;
  elsif p_do = 'resume' then update public.wc95_radio set started_at = started_at + (now() - paused_at), paused_at = null where live_id = p_live and paused_at is not null;
  elsif p_do = 'restart' then update public.wc95_radio set started_at = now(), paused_at = null where live_id = p_live and song_id is not null;
  -- Two people pressing skip together skip one song, not two.
  elsif p_do = 'skip' then if r.song_id = p_song then perform public.wc95_next(p_live); end if;
  elsif p_do = 'play' then
    if not exists (select 1 from public.wc95_songs where id = p_song and live_id = p_live and state = 'waiting') then raise exception 'That song isn''t on the list anymore'; end if;
    perform public.wc95_next(p_live, p_song);
  else raise exception 'Unknown'; end if;
end $$;

-- Taps from anybody: vote a song up, vote to skip it, or say it finished.
create or replace function public.wc95_tap(p_song uuid, p_kind text, p_on boolean default true) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); s public.wc95_songs; r public.wc95_radio; room int; taps int;
begin
  perform public.wc61_assert_active();
  select * into s from public.wc95_songs where id = p_song;
  if not found or not public.wc70_can_talk(me, s.live_id) or not public.wc95_in(me, s.live_id) then raise exception 'You can''t do that in this one'; end if;
  r := public.wc95_hold(s.live_id);
  if p_kind = 'up' then
    if exists (select 1 from public.wc95_songs where id = p_song and state <> 'waiting') then return; end if;
  elsif r.song_id is distinct from p_song then return;
  elsif p_kind = 'skip' and not r.vote_skip then raise exception 'Skipping by vote is off'; end if;
  if not p_on then delete from public.wc95_taps where song_id = p_song and user_id = me and kind = p_kind; return; end if;
  insert into public.wc95_taps (song_id, user_id, kind) values (p_song, me, p_kind) on conflict do nothing;
  if p_kind = 'up' then return; end if;
  if p_kind = 'end' and public.wc95_runs(me, s.live_id) then perform public.wc95_next(s.live_id); return; end if;
  select count(*) into room from public.wc70_people where live_id = s.live_id and role <> 'removed' and beat_at > now() - interval '30 seconds';
  select count(*) into taps from public.wc95_taps where song_id = p_song and kind = p_kind;
  -- Half the room skips. Three phones are enough to say that a song has finished.
  if taps >= (case when p_kind = 'end' then least(3, ceil(room / 2.0)) else ceil(room / 2.0) end) then perform public.wc95_next(s.live_id); end if;
end $$;

create or replace function public.wc95_drop(p_song uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  delete from public.wc95_songs where id = p_song and state = 'waiting' and (added_by = auth.uid() or public.wc95_runs(auth.uid(), live_id));
  if not found then raise exception 'You can''t take that one off'; end if;
end $$;

-- Changes only what it's given.
create or replace function public.wc95_set(p_live uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); boss boolean := public.wc70_is_owner(me); host boolean;
begin
  perform public.wc61_assert_active();
  select l.host_id = me into host from public.wc70_lives l where l.id = p_live and l.ended_at is null;
  if not public.wc70_can_talk(me, p_live) then raise exception 'This live is over'; end if;
  -- The host always decides what may play into their live, whoever has the aux.
  if p - 'air_ok' <> '{}'::jsonb and not public.wc95_runs(me, p_live) then raise exception '%', case when public.wc95_aux(p_live) is not null then 'Somebody who runs the app has the aux right now' else 'Only the host or the DJ can do that' end; end if;
  if p ?| array['dj', 'air_ok'] and not (coalesce(host, false) or boss) then raise exception 'Only the host can do that'; end if;
  if p ? 'light' and not boss then raise exception 'Only the people who run the app can do that'; end if;
  if p->>'dj' is not null and not (public.wc95_in((p->>'dj')::uuid, p_live) and public.wc70_can_talk((p->>'dj')::uuid, p_live)) then raise exception 'They have to be in the live'; end if;
  perform public.wc95_hold(p_live);
  update public.wc95_radio set
    who = coalesce(p->>'who', who), volume = coalesce((p->>'volume')::int, volume), duck = coalesce((p->>'duck')::boolean, duck), vote_skip = coalesce((p->>'vote_skip')::boolean, vote_skip),
    hidden = coalesce((p->>'hidden')::boolean, hidden), air_ok = coalesce((p->>'air_ok')::boolean, air_ok),
    song_limit = case when p ? 'limit' then (p->>'limit')::int else song_limit end,
    dj_id = case when p ? 'dj' then (p->>'dj')::uuid else dj_id end,
    light = case when p ? 'light' then lower(p->>'light') else light end
  where live_id = p_live;
end $$;

-- The booth: take the aux in this live, or play its radio to every live. The owner can take over from a co-owner, never the other way round.
create or replace function public.wc95_booth(p_live uuid, p_aux boolean default null, p_air boolean default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if not public.wc70_is_owner(me) then raise exception 'Only the people who run the app can do that'; end if;
  if not public.wc95_runs(me, p_live) then raise exception 'The owner has the aux right now'; end if;
  perform public.wc95_hold(p_live);
  if p_aux then update public.wc95_radio set aux = me where live_id = p_live; perform public.wc95_do(p_live, 'on');
  elsif not p_aux then update public.wc95_radio set aux = null, light = null where live_id = p_live; delete from public.wc95_air where live_id = p_live; end if;
  if p_air then
    if public.wc95_aux(p_live) is distinct from me then raise exception 'Take the aux first'; end if;
    perform pg_advisory_xact_lock(hashtextextended('wc95-air', 0));
    if not public.wc82_is_top(me) and exists (select 1 from public.wc95_air a where a.user_id <> me and public.wc82_is_top(a.user_id) and public.wc95_in(a.user_id, a.live_id)) then raise exception 'The owner is playing to every live right now'; end if;
    insert into public.wc95_air (user_id, live_id) values (me, p_live) on conflict (one) do update set user_id = excluded.user_id, live_id = excluded.live_id;
  elsif not p_air then delete from public.wc95_air where live_id = p_live; end if;
end $$;

do $$ declare t text; f record; begin
  foreach t in array array['radio', 'songs', 'taps', 'air'] loop
    execute format('alter table public.wc95_%s enable row level security', t);
    execute format('revoke all on public.wc95_%s from public, anon, authenticated', t);
    execute format('grant all on public.wc95_%s to service_role', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc95\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('wc95_see', 'wc95_do', 'wc95_tap', 'wc95_drop', 'wc95_set', 'wc95_booth') then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.proname in ('wc95_add', 'wc95_may_add') then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
