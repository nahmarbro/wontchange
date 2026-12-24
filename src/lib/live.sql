-- Live rooms: friends-only and public lives.
-- Additive only: 7 new tables and new functions. No existing table, row or policy is changed.
-- Video and voice go through Cloudflare Realtime. The database decides who may watch, talk, or be on camera; the
-- server (live.functions.ts) asks it before every media request. Browsers never see Cloudflare's key or session ids.
-- Browsers poll wc70_beat() directly on Supabase, so a live doesn't use up the app's daily Cloudflare Worker requests.

create table if not exists public.wc70_settings (
  id int primary key default 1 check (id = 1),
  lives_on boolean not null default false, -- off: only staff can host, so they can try it first
  public_on boolean not null default false,        -- the owner turns public lives on
  month_gb int not null default 800,               -- stop well before Cloudflare's 1,000 free GB
  day_checks int not null default 120              -- picture checks a day for public lives (free AI is limited)
);
insert into public.wc70_settings (id) values (1) on conflict do nothing;

-- Members staff have confirmed are 18 or older. Needed to host, chat or go on camera in a public live.
create table if not exists public.wc70_adults (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.wc70_lives (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  is_public boolean not null default false,
  voice boolean not null default false,
  hearts int not null default 0,
  started_at timestamptz not null default now(),
  beat_at timestamptz not null default now(),
  check_at timestamptz not null default now(),      -- when a picture check was last handed out
  checked_at timestamptz not null default now(),    -- when one last passed
  check_no int not null default 0,
  ended_at timestamptz,
  end_reason text
);
create unique index if not exists wc70_one_live on public.wc70_lives (host_id) where ended_at is null;
create index if not exists wc70_lives_on on public.wc70_lives (started_at desc) where ended_at is null;

create table if not exists public.wc70_people (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'watching' check (role in ('watching', 'asking', 'stage', 'removed')),
  muted boolean not null default false,             -- muted by the host
  quiet boolean not null default false,             -- muted themselves
  session_id text,
  sent jsonb not null default '[]'::jsonb,          -- [{"mid","name","kind"}] this person is sending
  got jsonb not null default '[]'::jsonb,           -- mids this person is receiving, so they can be cut off
  joined_at timestamptz not null default now(),
  beat_at timestamptz not null default now(),
  unique (live_id, user_id)
);
alter table public.wc70_people
  add column if not exists cam_off boolean not null default false,     -- on the live with their camera off
  add column if not exists screen boolean not null default false,      -- showing their screen instead of a camera
  add column if not exists share_muted boolean not null default false, -- the host muted the sound of their screen
  add column if not exists share_off boolean not null default false,   -- the host stopped them from sharing
  add column if not exists was_up boolean not null default false,      -- closed the app while on the panel: they can go back up without asking
  add column if not exists benched boolean not null default false;     -- taken off the panel: only the host can bring them back
alter table public.wc70_lives
  add column if not exists allow_ask boolean not null default true,
  add column if not exists allow_chat boolean not null default true,
  add column if not exists allow_share boolean not null default true,
  add column if not exists movie_night boolean not null default false,
  add column if not exists pinned boolean not null default false;
create index if not exists wc70_people_user on public.wc70_people (user_id);

create table if not exists public.wc70_chat (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists wc70_chat_live on public.wc70_chat (live_id, created_at desc);
create index if not exists wc70_chat_user on public.wc70_chat (user_id);

create table if not exists public.wc70_reports (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 300),
  created_at timestamptz not null default now(),
  unique (live_id, reporter_id)
);
create index if not exists wc70_reports_by on public.wc70_reports (reporter_id);

create table if not exists public.wc70_usage (
  month date primary key,
  bytes bigint not null default 0,
  checks jsonb not null default '{}'::jsonb         -- {"2026-12-23": 14}
);

-- ===== Rules (used by everything below) =====
create or replace function public.wc70_over_limit() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select u.bytes from public.wc70_usage u where u.month = date_trunc('month', now() at time zone 'utc')::date), 0) >= s.month_gb * 1000000000::bigint
  from public.wc70_settings s;
$$;

create or replace function public.wc70_checks_left() returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select greatest(0, s.day_checks - coalesce((select (u.checks->>((now() at time zone 'utc')::date::text))::int from public.wc70_usage u where u.month = date_trunc('month', now() at time zone 'utc')::date), 0))
  from public.wc70_settings s;
$$;

create or replace function public.wc70_is_adult(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc70_adults where user_id = p_user);
$$;

-- Anyone in a live can invite anyone. In a friends live, the host says yes first when it isn't one of their friends.
create table if not exists public.wc72_invites (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  by_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('yes', 'wait', 'no')),
  created_at timestamptz not null default now(),
  unique (live_id, user_id)
);
alter table public.wc72_invites add column if not exists stage boolean not null default false; -- they can go up on the panel without asking
create index if not exists wc72_invites_user on public.wc72_invites (user_id);
create index if not exists wc72_invites_by on public.wc72_invites (by_id);

create or replace function public.wc72_invited(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc72_invites where live_id = p_live and user_id = p_user and status = 'yes');
$$;

-- The app's one owner. Admins and moderators don't count.
create or replace function public.wc70_is_owner(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc3_roles r where r.user_id = p_user and r.role = 'owner');
$$;

create or replace function public.wc70_can_watch(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.wc70_lives l
    join public.profiles h on h.id = l.host_id and not h.suspended
    join public.profiles me on me.id = p_user and not me.suspended
    cross join public.wc70_settings s
    where l.id = p_live and l.ended_at is null and (s.lives_on or public.is_staff(l.host_id))
      and (l.beat_at > now() - interval '2 minutes' or l.host_id = p_user)
      and not exists (select 1 from public.wc70_people x where x.live_id = l.id and x.user_id = p_user and x.role = 'removed')
      and (l.host_id = p_user
        or (not public.wc67_blocked(p_user, l.host_id) and (
          case when l.is_public then s.public_on else public.wc3_mutual(p_user, l.host_id) or public.wc72_invited(p_user, l.id) end
          -- The owner can go into any live. Everybody in it is told. A host who blocked them still keeps them out.
          or public.wc70_is_owner(p_user)
          -- Staff can step into any public live, and into a friends live once somebody has reported it.
          or (public.is_staff(p_user) and exists (select 1 from public.wc70_reports r where r.live_id = l.id)))))
  );
$$;

-- Chat, ask to join, and be on camera. Public lives need staff approval as 18+.
create or replace function public.wc70_can_talk(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc70_can_watch(p_user, p_live)
    and exists (select 1 from public.wc70_lives l where l.id = p_live
      and case when l.is_public then public.wc70_is_adult(p_user) else l.host_id = p_user or public.wc3_mutual(p_user, l.host_id) or public.wc72_invited(p_user, l.id) or public.wc70_is_owner(p_user) end);
$$;

-- ===== Called by the browser. auth.uid() decides who you are. =====

-- One call every few seconds: says you're still here and returns everything the screen needs.
drop function if exists public.wc70_beat(uuid, int, boolean);
create or replace function public.wc70_beat(p_live uuid, p_hearts int default 0, p_quiet boolean default false, p_cam_off boolean default null, p_screen boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); l public.wc70_lives; p public.wc70_people; secs numeric; streams bigint; want_check boolean := false; host boolean; away boolean; boss boolean; room int; result jsonb;
begin
  perform public.wc61_assert_active();
  select * into l from public.wc70_lives where id = p_live;
  if not found then return jsonb_build_object('over', 'This live is over.'); end if;
  if l.ended_at is not null then
    return jsonb_build_object('over', case l.end_reason when 'limit' then 'Lives are paused until next month.' when 'unsafe' then 'This live was stopped by the safety check.'
      when 'unchecked' then 'This live stopped because it couldn''t be safety-checked.' when 'reports' then 'This live was stopped after reports.' when 'staff' then 'A moderator ended this live.' else 'This live is over.' end);
  end if;
  if not public.wc70_can_watch(me, p_live) then
    return jsonb_build_object('over', case when l.beat_at <= now() - interval '2 minutes' then 'This live is over.' else 'You can''t watch this live.' end);
  end if;
  host := l.host_id = me; boss := public.wc70_is_owner(me);
  select * into p from public.wc70_people where live_id = p_live and user_id = me;
  if not found then
    select count(*) into room from public.wc70_people where live_id = p_live and beat_at > now() - interval '30 seconds';
    if room >= 50 and not host and not boss then return jsonb_build_object('over', 'This live is full right now.'); end if;
    insert into public.wc70_people (live_id, user_id, role) values (p_live, me, case when host then 'stage' else 'watching' end)
      on conflict (live_id, user_id) do update set beat_at = now() returning * into p;
  end if;

  -- Rough, deliberately high estimate of what Cloudflare sends this person.
  secs := least(extract(epoch from now() - p.beat_at), 15);
  select coalesce(sum(case when x.screen and not l.voice then 260000 when l.voice or x.cam_off then 10000 else (select case when count(*) > 9 then 22000 when count(*) > 4 then 45000 else 90000 end from public.wc70_people n where n.live_id = p_live and n.role = 'stage') end), 0) into streams from public.wc70_people x where x.live_id = p_live and x.role = 'stage' and x.user_id <> me and x.sent <> '[]'::jsonb and x.beat_at > now() - interval '30 seconds';
  if streams > 0 and secs > 0 then
    insert into public.wc70_usage (month, bytes) values (date_trunc('month', now() at time zone 'utc')::date, (secs * streams)::bigint)
      on conflict (month) do update set bytes = public.wc70_usage.bytes + excluded.bytes;
  end if;
  update public.wc70_people set beat_at = now(), quiet = coalesce(p_quiet, false), cam_off = coalesce(p_cam_off, cam_off), screen = coalesce(p_screen, false) where id = p.id;

  -- A live goes on without its host, so whoever is still here does the host's housekeeping.
  away := not host and not exists (select 1 from public.wc70_people x where x.live_id = p_live and x.user_id = l.host_id and x.beat_at > now() - interval '15 seconds');
  if host or away then
    if public.wc70_over_limit() then
      update public.wc70_lives set ended_at = now(), end_reason = 'limit' where id = p_live;
      return jsonb_build_object('over', 'Lives are paused until next month.');
    end if;
    -- Someone who dropped off gives their spot back. Two minutes, because phones pause the app when you leave it.
    update public.wc70_people set was_up = was_up or role = 'stage', role = 'watching', sent = '[]'::jsonb where live_id = p_live and user_id not in (me, l.host_id) and ((role = 'stage' and beat_at < now() - interval '2 minutes') or (role = 'asking' and beat_at < now() - interval '30 seconds'));
  end if;

  -- Public video: a picture is checked every minute, taken in turn by the host's phone and by somebody watching.
  if l.is_public and not l.voice then
    if l.checked_at < now() - interval '4 minutes' then
      update public.wc70_lives set ended_at = now(), end_reason = 'unchecked' where id = p_live and ended_at is null;
      return jsonb_build_object('over', 'This live stopped because it couldn''t be safety-checked.');
    end if;
    update public.wc70_lives set check_at = now(), check_no = check_no + 1
      where id = p_live and ended_at is null and check_at < now() - interval '60 seconds'
        and (check_at < now() - interval '75 seconds' or (check_no % 2 = 0) = host)
        and exists (select 1 from public.wc70_people x where x.live_id = p_live and x.role = 'stage' and x.sent <> '[]'::jsonb and (not x.cam_off or x.screen))
      returning true into want_check;
    -- Nothing on camera yet means there is nothing to check.
    if not exists (select 1 from public.wc70_people x where x.live_id = p_live and x.role = 'stage' and x.sent <> '[]'::jsonb and (not x.cam_off or x.screen)) then
      update public.wc70_lives set checked_at = now() where id = p_live;
    end if;
  end if;

  update public.wc70_lives set beat_at = case when host then now() else beat_at end, hearts = hearts + greatest(0, least(coalesce(p_hearts, 0), 15))
    where id = p_live and (host or coalesce(p_hearts, 0) > 0);
  -- With the host gone it stays on for as long as somebody is on the panel, or for 10 minutes so the host can come back.
  if away and l.beat_at < now() - interval '15 seconds' then
    update public.wc70_lives set beat_at = now() where id = p_live and exists (select 1 from public.wc70_people x where x.live_id = p_live
      and ((x.role = 'stage' and x.user_id <> l.host_id and x.beat_at > now() - interval '15 seconds') or (x.user_id = l.host_id and x.beat_at > now() - interval '10 minutes')));
  end if;

  select jsonb_build_object(
    'title', l.title, 'is_public', l.is_public, 'voice', l.voice, 'started_at', l.started_at,
    'hearts', (select hearts from public.wc70_lives where id = p_live),
    'check', coalesce(want_check, false),
    'allow', jsonb_build_object('ask', l.allow_ask, 'chat', l.allow_chat, 'share', l.allow_share), 'extras', public.wc71_extras(me, p_live),
    'me', jsonb_build_object('role', p.role, 'muted', p.muted, 'host', host, 'staff', public.is_staff(me), 'helper', p.helper, 'owner', boss, 'can_talk', public.wc70_can_talk(me, p_live)),
    'host', (select jsonb_build_object('id', h.id, 'username', h.username, 'avatar_url', h.avatar_url) from public.profiles h where h.id = l.host_id),
    'watching', (select count(*) from public.wc70_people x where x.live_id = p_live and x.role in ('watching', 'asking') and x.beat_at > now() - interval '30 seconds'),
    'stage', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'user_id', x.user_id, 'username', u.username, 'avatar_url', u.avatar_url, 'muted', x.muted, 'quiet', x.quiet, 'cam_off', x.cam_off, 'screen', x.screen, 'share_muted', x.share_muted, 'share_off', x.share_off,
        'kinds', (select coalesce(jsonb_agg(t->>'kind'), '[]'::jsonb) from jsonb_array_elements(x.sent) t),
        -- Changes whenever they reconnect, without giving away the session itself.
        'key', case when x.sent <> '[]'::jsonb then md5(x.session_id || x.sent::text) end) order by (x.user_id = l.host_id) desc, x.joined_at)
      from public.wc70_people x join public.profiles u on u.id = x.user_id and not u.suspended
      -- Gone quiet for 15 seconds means the app was closed. Their picture goes away at once, and comes back if they do.
      where x.live_id = p_live and x.role = 'stage' and (x.user_id = me or (x.beat_at > now() - interval '15 seconds' and not public.wc67_blocked(me, x.user_id)))), '[]'::jsonb),
    'asking', case when host or boss then coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'username', u.username, 'avatar_url', u.avatar_url) order by x.beat_at)
      from public.wc70_people x join public.profiles u on u.id = x.user_id where x.live_id = p_live and x.role = 'asking'), '[]'::jsonb) end,
    'people', case when host or boss or p.helper then coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'username', u.username, 'helper', x.helper) order by u.username)
      from public.wc70_people x join public.profiles u on u.id = x.user_id where x.live_id = p_live and x.user_id <> me and x.role <> 'removed' and x.beat_at > now() - interval '30 seconds'), '[]'::jsonb) end,
    'chat', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'user_id', c.user_id, 'username', c.username, 'avatar_url', c.avatar_url, 'body', c.body) order by c.created_at)
      from (select k.*, u.username, u.avatar_url from public.wc70_chat k join public.profiles u on u.id = k.user_id and not u.suspended
            where k.live_id = p_live and (k.user_id = me or not public.wc67_blocked(me, k.user_id)) order by k.created_at desc limit 40) c), '[]'::jsonb)
  ) into result;
  return result;
end $$;

-- Lives you can open right now. Staff also see reported ones.
-- Closing the app. Everyone else sees you go right away, and the live carries on.
-- p_gone false is a phone that only paused the app: the spot is still yours when you open it again.
create or replace function public.wc70_leave(p_live uuid, p_gone boolean default true) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc70_people x set beat_at = least(x.beat_at, now() - interval '31 seconds'),
      was_up = x.was_up or (p_gone and x.role = 'stage' and l.host_id <> x.user_id),
      role = case when p_gone and x.role in ('stage', 'asking') and l.host_id <> x.user_id then 'watching' else x.role end,
      sent = case when p_gone then '[]'::jsonb else x.sent end
    from public.wc70_lives l where l.id = x.live_id and x.live_id = p_live and x.user_id = auth.uid() and x.role <> 'removed';
$$;

-- The owner can keep their own live at the top of everyone's list.
create or replace function public.wc70_pin_live(p_live uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not public.wc70_is_owner(auth.uid()) then raise exception 'Only the owner can pin a live'; end if;
  update public.wc70_lives set pinned = coalesce(p_on, false) where id = p_live and host_id = auth.uid() and ended_at is null;
  if not found then raise exception 'You can only pin your own live'; end if;
end $$;

create or replace function public.wc70_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'can_public', (select s.public_on and s.lives_on from public.wc70_settings s) and public.wc70_is_adult(auth.uid()),
    'on', ((select s.lives_on from public.wc70_settings s) or public.is_staff(auth.uid())) and not public.wc70_over_limit(), 'can_pin', public.wc70_is_owner(auth.uid()),
    'lives', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'is_public', x.is_public, 'voice', x.voice, 'mine', x.host_id = auth.uid(), 'pinned', x.pinned, 'movie', x.movie_night,
        'username', u.username, 'avatar_url', u.avatar_url,
        'reports', case when public.is_staff(auth.uid()) then (select count(*) from public.wc70_reports r where r.live_id = x.id) else 0 end,
        'watching', (select count(*) from public.wc70_people w where w.live_id = x.id and w.role in ('watching', 'asking') and w.beat_at > now() - interval '30 seconds'))
        order by x.pinned desc, x.is_public, x.started_at desc)
      from (select * from public.wc70_lives l where l.ended_at is null and l.beat_at > now() - interval '2 minutes' order by l.pinned desc, l.started_at desc limit 40) x
      join public.profiles u on u.id = x.host_id
      where public.wc70_can_watch(auth.uid(), x.id)), '[]'::jsonb));
$$;

create or replace function public.wc70_ask(p_live uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if p_on and not public.wc70_can_talk(me, p_live) then raise exception 'You can''t join this one'; end if;
  if p_on and not (select allow_ask from public.wc70_lives where id = p_live) then raise exception 'The host isn''t letting people join right now'; end if;
  update public.wc70_people set role = case when p_on then 'asking' else 'watching' end
    where live_id = p_live and user_id = me and role = case when p_on then 'watching' else 'asking' end;
end $$;

-- The host answers someone who asked. Up to 19 people on camera, host included.
create or replace function public.wc70_answer(p_live uuid, p_user uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  perform 1 from public.wc70_lives where id = p_live and (host_id = me or public.wc70_is_owner(me)) and ended_at is null for update;
  if not found then raise exception 'Only the host can do that'; end if;
  if not p_yes then update public.wc70_people set role = 'watching' where live_id = p_live and user_id = p_user and role = 'asking'; return; end if;
  if not public.wc70_can_talk(p_user, p_live) then raise exception 'They can''t join this one'; end if;
  if (select count(*) from public.wc70_people where live_id = p_live and role = 'stage') >= 19 then raise exception 'The panel is full. Take someone off first'; end if;
  if exists (select 1 from public.wc70_people x where x.live_id = p_live and x.role = 'stage' and public.wc67_blocked(x.user_id, p_user)) then raise exception 'They can''t join with the people on right now'; end if;
  update public.wc70_people set role = 'stage', muted = false, benched = false, sent = '[]'::jsonb where live_id = p_live and user_id = p_user and role = 'asking' and beat_at > now() - interval '30 seconds';
  if not found then raise exception 'They''re not waiting anymore'; end if;
end $$;

create or replace function public.wc70_mute(p_live uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc70_lives l where l.id = p_live and l.ended_at is null and (l.host_id = auth.uid() or public.wc70_is_owner(auth.uid()) or (l.host_id <> p_user and public.wc72_is_helper(auth.uid(), p_live)))) then raise exception 'Only the host can do that'; end if;
  if public.wc70_is_owner(p_user) and p_user <> auth.uid() then raise exception 'You can''t mute the owner'; end if;
  update public.wc70_people set muted = p_on where live_id = p_live and user_id = p_user and role = 'stage';
end $$;

-- The host's settings for this live.
create or replace function public.wc70_options(p_live uuid, p_ask boolean, p_chat boolean, p_share boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc70_lives set allow_ask = p_ask, allow_chat = p_chat, allow_share = p_share where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null;
  if not found then raise exception 'Only the host can do that'; end if;
end $$;

-- The host mutes the sound of somebody's screen, or stops them from sharing at all.
create or replace function public.wc70_share(p_live uuid, p_user uuid, p_muted boolean, p_off boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc70_lives where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null) then raise exception 'Only the host can do that'; end if;
  update public.wc70_people set share_muted = p_muted, share_off = p_off where live_id = p_live and user_id = p_user;
end $$;

-- Staff page: the switch (admins only) and who is approved as 18+.
create or replace function public.wc70_staff() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.is_staff(auth.uid()) then jsonb_build_object(
    'admin', public.has_role(auth.uid(), 'admin'),
    'lives_on', s.lives_on, 'public_on', s.public_on, 'month_gb', s.month_gb,
    'used_gb', round(coalesce((select u.bytes from public.wc70_usage u where u.month = date_trunc('month', now() at time zone 'utc')::date), 0) / 1000000000.0, 1),
    'checks_left', public.wc70_checks_left(),
    'adults', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username) order by p.username) from public.wc70_adults a join public.profiles p on p.id = a.user_id), '[]'::jsonb)
  ) end from public.wc70_settings s;
$$;

create or replace function public.wc70_set_switch(p_public boolean, p_lives boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only an owner can change this'; end if;
  update public.wc70_settings set public_on = p_public, lives_on = p_lives where id = 1;
  update public.wc70_lives set ended_at = now(), end_reason = 'staff' where ended_at is null and (not p_lives or (is_public and not p_public));
end $$;

create or replace function public.wc70_set_adult(p_username text, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare target uuid;
begin
  perform public.wc61_assert_active();
  if not public.is_staff(auth.uid()) then raise exception 'Only staff can do that'; end if;
  select id into target from public.profiles where username = lower(ltrim(btrim(p_username), '@'));
  if target is null then raise exception 'No member with that username'; end if;
  if p_on and target = auth.uid() and not public.has_role(auth.uid(), 'admin') then raise exception 'Someone else on staff has to approve you'; end if;
  if p_on then insert into public.wc70_adults (user_id, approved_by) values (target, auth.uid()) on conflict do nothing;
  else
    delete from public.wc70_adults where user_id = target;
    update public.wc70_lives set ended_at = now(), end_reason = 'staff' where host_id = target and is_public and ended_at is null;
    update public.wc70_people x set role = 'watching', sent = '[]'::jsonb from public.wc70_lives l where l.id = x.live_id and l.is_public and l.ended_at is null and x.user_id = target and x.role in ('stage', 'asking');
  end if;
end $$;

-- ===== Called only by the app's server (service role) =====
create or replace function public.wc70_start(p_user uuid, p_title text, p_public boolean, p_voice boolean) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare t text := btrim(coalesce(p_title, '')); lid uuid; s public.wc70_settings;
begin
  perform public.wc67_assert_user(p_user);
  select * into s from public.wc70_settings;
  if not s.lives_on and not public.is_staff(p_user) then raise exception 'Lives are turned off right now'; end if;
  if public.wc70_over_limit() then raise exception 'Lives are paused until next month'; end if;
  if char_length(t) not between 1 and 60 then raise exception 'Give your live a title (up to 60 characters)'; end if;
  if p_public then
    if not (s.public_on and s.lives_on) then raise exception 'Public lives aren''t open yet'; end if;
    if not public.wc70_is_adult(p_user) then raise exception 'Public lives are for members approved as 18+. Ask a moderator'; end if;
    if not p_voice and public.wc70_checks_left() < 5 then raise exception 'Public video is done for today. Try voice, or a friends live'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('wc70-start', 0));
  if (select count(*) from public.wc70_lives where host_id = p_user and started_at > now() - interval '1 hour') >= 10 then raise exception 'That''s a lot of lives. Take a short break'; end if;
  update public.wc70_lives set ended_at = now(), end_reason = 'host' where ended_at is null and (host_id = p_user or beat_at < now() - interval '2 minutes');
  if (select count(*) from public.wc70_lives where ended_at is null) >= 10 then raise exception 'Too many lives are on right now. Try again soon'; end if;
  insert into public.wc70_lives (host_id, title, is_public, voice, pinned) values (p_user, t, p_public, p_voice, public.wc70_is_owner(p_user) and coalesce((select o.auto_pin from public.wc81_owner o), false)) returning id into lid;
  insert into public.wc70_people (live_id, user_id, role) values (lid, p_user, 'stage');
  return lid;
end $$;

-- Remembers which Cloudflare session belongs to whom.
create or replace function public.wc70_set_session(p_user uuid, p_live uuid, p_session text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.wc70_can_watch(p_user, p_live) then raise exception 'You can''t watch this live'; end if;
  update public.wc70_people set session_id = p_session, sent = '[]'::jsonb, got = '[]'::jsonb where live_id = p_live and user_id = p_user and role <> 'removed';
  if not found then raise exception 'You can''t watch this live'; end if;
end $$;

-- Your own session, if you may still use it. p_send also requires being on camera.
create or replace function public.wc70_session(p_user uuid, p_live uuid, p_send boolean) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('session', p.session_id, 'voice', l.voice)
  from public.wc70_people p join public.wc70_lives l on l.id = p.live_id
  where p.live_id = p_live and p.user_id = p_user and p.session_id is not null and public.wc70_can_watch(p_user, p_live)
    and (not p_send or (p.role = 'stage' and public.wc70_can_talk(p_user, p_live)));
$$;

create or replace function public.wc70_sent(p_user uuid, p_live uuid, p_session text, p_tracks jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.wc70_people set sent = p_tracks where live_id = p_live and user_id = p_user and role = 'stage' and session_id = p_session and public.wc70_can_talk(p_user, p_live);
  return found;
end $$;

-- What to receive from somebody on camera.
create or replace function public.wc70_source(p_user uuid, p_live uuid, p_person uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('session', x.session_id, 'tracks', x.sent) from public.wc70_people x
  where x.id = p_person and x.live_id = p_live and x.role = 'stage' and x.user_id <> p_user and x.sent <> '[]'::jsonb
    and public.wc70_can_watch(p_user, p_live) and not public.wc67_blocked(p_user, x.user_id);
$$;

create or replace function public.wc70_got(p_user uuid, p_live uuid, p_session text, p_mids jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc70_people set got = got || p_mids where live_id = p_live and user_id = p_user and session_id = p_session;
$$;

-- Step off camera (yourself), be taken off, or be removed for good. Returns what the server has to cut off.
create or replace function public.wc70_take_off(p_user uuid, p_live uuid, p_target uuid, p_remove boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.wc70_lives; x public.wc70_people;
begin
  select * into l from public.wc70_lives where id = p_live;
  if not found then raise exception 'This live is over'; end if;
  if p_target = l.host_id then raise exception 'The host can end the live instead'; end if;
  if public.wc70_is_owner(p_target) and p_target <> p_user then raise exception 'You can''t take the owner off'; end if;
  if not (l.host_id = p_user or public.wc70_is_owner(p_user) or public.is_staff(p_user) or (public.wc72_is_helper(p_user, p_live) and not public.wc72_is_helper(p_target, p_live)) or (p_target = p_user and not p_remove)) then raise exception 'Only the host can do that'; end if;
  select * into x from public.wc70_people where live_id = p_live and user_id = p_target for update;
  if not found then return null; end if;
  update public.wc70_people set role = case when p_remove or role = 'removed' then 'removed' else 'watching' end, sent = '[]'::jsonb, session_id = case when p_remove then null else session_id end, benched = benched or p_user <> p_target where id = x.id;
  if p_remove then delete from public.wc70_chat where live_id = p_live and user_id = p_target; end if;
  return jsonb_build_object('session', x.session_id, 'mids', (select coalesce(jsonb_agg(t->>'mid'), '[]'::jsonb) from jsonb_array_elements(x.sent) t) || case when p_remove then x.got else '[]'::jsonb end);
end $$;

-- Everything still being sent in a live, so ending it really ends it.
create or replace function public.wc70_cutoff(p_live uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('session', session_id, 'mids', (select jsonb_agg(t->>'mid') from jsonb_array_elements(sent) t))), '[]'::jsonb)
  from public.wc70_people where live_id = p_live and session_id is not null and sent <> '[]'::jsonb;
$$;

create or replace function public.wc70_end(p_user uuid, p_live uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.wc70_lives set ended_at = now(), end_reason = case when host_id = p_user then 'host' else 'staff' end
    where id = p_live and ended_at is null and (host_id = p_user or public.is_staff(p_user));
  if not found and not exists (select 1 from public.wc70_lives where id = p_live and ended_at is not null) then raise exception 'Only the host can end this'; end if;
end $$;

create or replace function public.wc70_say(p_user uuid, p_live uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if not public.wc70_can_talk(p_user, p_live) then raise exception 'You can''t chat in this one'; end if;
  if not exists (select 1 from public.wc70_lives where id = p_live and (allow_chat or host_id = p_user or public.wc70_is_owner(p_user))) then raise exception 'The host turned chat off'; end if;
  if exists (select 1 from public.wc70_chat where live_id = p_live and user_id = p_user and created_at > now() - interval '1.5 seconds') then raise exception 'Slow down a little'; end if;
  if exists (select 1 from public.wc70_lives l join public.wc70_chat c on c.live_id = l.id and c.user_id = p_user where l.id = p_live and l.host_id <> p_user and not public.wc70_is_owner(p_user) and c.created_at > now() - l.slow_seconds * interval '1 second') then
    raise exception 'Slow chat is on. Wait a few seconds'; end if;
  insert into public.wc70_chat (live_id, user_id, body) values (p_live, p_user, btrim(p_body));
end $$;

-- Tells staff right away. Three different people, or anything about a child or nudity, stops the live on the spot.
create or replace function public.wc70_report(p_user uuid, p_live uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare l public.wc70_lives; host text; stop boolean; who uuid[]; secret text;
begin
  perform public.wc67_assert_user(p_user);
  select * into l from public.wc70_lives where id = p_live;
  if not found or not exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user) then raise exception 'You can only report a live you''ve been in'; end if;
  insert into public.wc70_reports (live_id, reporter_id, reason) values (p_live, p_user, left(btrim(p_reason), 300)) on conflict (live_id, reporter_id) do update set reason = excluded.reason;
  insert into public.reports (reporter_id, profile_id, reason) values (p_user, l.host_id, left('LIVE "' || l.title || '": ' || btrim(p_reason), 500));
  stop := p_reason ~* '(child|minor|kid|underage|under 18|abuse|naked|nude|nudity|sexual|groom)' or (select count(*) from public.wc70_reports where live_id = p_live) >= 3;
  if stop then update public.wc70_lives set ended_at = now(), end_reason = 'reports' where id = p_live and ended_at is null; end if;
  begin
    select array_agg(distinct r.user_id) into who from public.user_roles r where public.is_staff(r.user_id) and exists (select 1 from public.wc65_push_subscriptions s where s.user_id = r.user_id);
    select username into host from public.profiles where id = l.host_id;
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
    if who is not null and secret is not null then
      perform net.http_post(url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify',
        headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
        body := jsonb_build_object('recipients', to_jsonb(who[1:200]), 'title', 'Live reported', 'body', '@' || host || case when stop then '''s live was stopped' else '''s live needs a look' end, 'url', '/live/' || p_live::text, 'tag', 'live-' || p_live::text));
    end if;
  exception when others then null; -- An alert that can't be sent must never lose the report.
  end;
  return stop;
end $$;

-- Before a picture check: is this person in the live, and is there any of today's allowance left?
create or replace function public.wc70_check_start(p_user uuid, p_live uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare today text := (now() at time zone 'utc')::date::text;
begin
  if not public.wc70_can_watch(p_user, p_live) or not exists (select 1 from public.wc70_lives where id = p_live and is_public and not voice and checked_at < now() - interval '20 seconds')
     or not exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user) or public.wc70_checks_left() < 1 then return false; end if;
  insert into public.wc70_usage (month, checks) values (date_trunc('month', now() at time zone 'utc')::date, jsonb_build_object(today, 1))
    on conflict (month) do update set checks = public.wc70_usage.checks || jsonb_build_object(today, coalesce((public.wc70_usage.checks->>today)::int, 0) + 1);
  return true;
end $$;

create or replace function public.wc70_check_done(p_live uuid, p_ok boolean) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc70_lives set checked_at = case when p_ok then now() else checked_at end, ended_at = case when p_ok then ended_at else coalesce(ended_at, now()) end,
    end_reason = case when p_ok then end_reason else coalesce(end_reason, 'unsafe') end where id = p_live;
$$;

-- ===== Who can call what =====
do $$ declare t text; f record; begin
  foreach t in array array['settings', 'adults', 'lives', 'people', 'chat', 'reports', 'usage'] loop
    execute format('alter table public.wc70_%s enable row level security', t);
    execute format('revoke all on public.wc70_%s from public, anon, authenticated', t);
    execute format('grant all on public.wc70_%s to service_role', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc70\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('wc70_beat', 'wc70_list', 'wc70_pin_live', 'wc70_leave', 'wc70_ask', 'wc70_answer', 'wc70_mute', 'wc70_options', 'wc70_share', 'wc70_staff', 'wc70_set_switch', 'wc70_set_adult') then
      execute format('grant execute on function %s to authenticated', f.sig);
    else
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;
