-- Co-owners get the owner's settings and the owner's place in lives, with a look of their own.
-- Runs after owner.sql, live.sql and live-extras.sql. The functions at the bottom replace the ones in those files.
create table if not exists public.wc82_co_owners (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  called text check (char_length(called) between 1 and 20),   -- the name in their entrance
  auto_pin boolean not null default true,
  entrance boolean not null default true,
  glow boolean not null default true,
  name boolean not null default true,
  tag text default 'CO-OWNER' check (char_length(tag) between 1 and 12),
  profile boolean not null default true,
  colors text[] not null default array['#7c5cff', '#3ddc97', '#ffb84d'],
  dots text[] not null default '{}',                          -- added to the owner's on the sign in page
  post uuid references public.posts(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists wc82_co_owners_post on public.wc82_co_owners (post);
alter table public.wc82_co_owners enable row level security;
revoke all on public.wc82_co_owners from public, anon, authenticated;
grant all on public.wc82_co_owners to service_role;
alter table public.wc81_owner add column if not exists called text check (char_length(called) between 1 and 20);

-- The one owner. Nobody else can mute them or take them off.
create or replace function public.wc82_is_top(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc3_roles r where r.user_id = p_user and r.role = 'owner');
$$;
-- Despite its name: the owner or a co-owner. Every live rule asks this one.
create or replace function public.wc70_is_owner(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc82_is_top(p_user) or exists (select 1 from public.wc82_co_owners c join public.profiles u on u.id = c.user_id and not u.suspended where c.user_id = p_user);
$$;
-- For the signed in person, so the app's server can ask on their behalf.
create or replace function public.wc82_runs_app() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.wc70_is_owner(auth.uid()), false);
$$;
create or replace function public.wc82_auto_pin(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(case when public.wc82_is_top(p_user) then (select o.auto_pin from public.wc81_owner o) else (select c.auto_pin from public.wc82_co_owners c where c.user_id = p_user) end, false);
$$;

-- What everybody's app needs to draw, the owner first. wc81_look() stays for apps that are still open on the old version.
create or replace function public.wc82_looks() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'username', u.username, 'top', x.top, 'called', x.called, 'auto_pin', x.auto_pin, 'entrance', x.entrance, 'glow', x.glow, 'name', x.name, 'tag', x.tag, 'profile', x.profile, 'colors', x.colors, 'dots', x.dots,
    'post', (select p.id from public.posts p where p.id = x.post and p.status = 'published' and p.kind = 'post' and p.user_id = u.id)) order by x.top desc, u.username), '[]'::jsonb)
  from (select r.user_id, true as top, o.called, o.auto_pin, o.entrance, o.glow, o.name, o.tag, o.profile, o.colors, o.dots, o.post from public.wc81_owner o join public.wc3_roles r on r.role = 'owner'
    union all select c.user_id, false, c.called, c.auto_pin, c.entrance, c.glow, c.name, c.tag, c.profile, c.colors, c.dots, c.post from public.wc82_co_owners c where not public.wc82_is_top(c.user_id)) x
  join public.profiles u on u.id = x.user_id and not u.suspended;
$$;

-- Changes only what it's given, and only the caller's own.
create or replace function public.wc81_set(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not public.wc70_is_owner(auth.uid()) then raise exception 'Only the owner can do that'; end if;
  if p ? 'tag' and char_length(btrim(p->>'tag')) > 12 then raise exception 'Keep your tag to 12 letters'; end if;
  if p ? 'called' and char_length(btrim(p->>'called')) > 20 then raise exception 'Keep your name to 20 letters'; end if;
  if p->>'post' is not null and not exists (select 1 from public.posts where id = (p->>'post')::uuid and user_id = auth.uid() and kind = 'post' and status = 'published' and expires_at is null) then raise exception 'You can only pin your own post'; end if;
  if public.wc82_is_top(auth.uid()) then
    update public.wc81_owner set
      auto_pin = coalesce((p->>'auto_pin')::boolean, auto_pin), entrance = coalesce((p->>'entrance')::boolean, entrance), glow = coalesce((p->>'glow')::boolean, glow),
      name = coalesce((p->>'name')::boolean, name), profile = coalesce((p->>'profile')::boolean, profile),
      tag = case when p ? 'tag' then nullif(btrim(p->>'tag'), '') else tag end,
      called = case when p ? 'called' then nullif(btrim(p->>'called'), '') else called end,
      post = case when p ? 'post' then (p->>'post')::uuid else post end,
      colors = case when p ? 'colors' then public.wc81_colors(p->'colors', 3, 3) else colors end,
      dots = case when p ? 'dots' then public.wc81_colors(p->'dots', 1, 12) else dots end,
      updated_at = now()
    -- Supabase refuses any update without a where, even on a table with one row.
    where one = true;
  else
    update public.wc82_co_owners set
      auto_pin = coalesce((p->>'auto_pin')::boolean, auto_pin), entrance = coalesce((p->>'entrance')::boolean, entrance), glow = coalesce((p->>'glow')::boolean, glow),
      name = coalesce((p->>'name')::boolean, name), profile = coalesce((p->>'profile')::boolean, profile),
      tag = case when p ? 'tag' then nullif(btrim(p->>'tag'), '') else tag end,
      called = case when p ? 'called' then nullif(btrim(p->>'called'), '') else called end,
      post = case when p ? 'post' then (p->>'post')::uuid else post end,
      colors = case when p ? 'colors' then public.wc81_colors(p->'colors', 3, 3) else colors end,
      dots = case when p ? 'dots' then coalesce(public.wc81_colors(p->'dots', 0, 12), '{}') else dots end,
      updated_at = now()
    where user_id = auth.uid();
  end if;
end $$;

revoke all on function public.wc82_is_top(uuid), public.wc82_auto_pin(uuid), public.wc82_runs_app(), public.wc82_looks() from public, anon, authenticated;
grant execute on function public.wc82_is_top(uuid), public.wc82_auto_pin(uuid) to service_role;
grant execute on function public.wc82_runs_app() to authenticated, service_role;
grant execute on function public.wc82_looks() to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.wc70_mute(p_live uuid, p_user uuid, p_on boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc70_lives l where l.id = p_live and l.ended_at is null and (l.host_id = auth.uid() or public.wc70_is_owner(auth.uid()) or (l.host_id <> p_user and public.wc72_is_helper(auth.uid(), p_live)))) then raise exception 'Only the host can do that'; end if;
  if public.wc70_is_owner(p_user) and p_user <> auth.uid() and not public.wc82_is_top(auth.uid()) then raise exception 'You can''t mute the people who run the app'; end if;
  update public.wc70_people set muted = p_on where live_id = p_live and user_id = p_user and role = 'stage';
end $function$;

CREATE OR REPLACE FUNCTION public.wc70_take_off(p_user uuid, p_live uuid, p_target uuid, p_remove boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare l public.wc70_lives; x public.wc70_people;
begin
  select * into l from public.wc70_lives where id = p_live;
  if not found then raise exception 'This live is over'; end if;
  if p_target = l.host_id then raise exception 'The host can end the live instead'; end if;
  if public.wc70_is_owner(p_target) and p_target <> p_user and not public.wc82_is_top(p_user) then raise exception 'You can''t take off the people who run the app'; end if;
  if not (l.host_id = p_user or public.wc70_is_owner(p_user) or public.is_staff(p_user) or (public.wc72_is_helper(p_user, p_live) and not public.wc72_is_helper(p_target, p_live)) or (p_target = p_user and not p_remove)) then raise exception 'Only the host can do that'; end if;
  select * into x from public.wc70_people where live_id = p_live and user_id = p_target for update;
  if not found then return null; end if;
  update public.wc70_people set role = case when p_remove or role = 'removed' then 'removed' else 'watching' end, sent = '[]'::jsonb, session_id = case when p_remove then null else session_id end, benched = benched or p_user <> p_target where id = x.id;
  if p_remove then delete from public.wc70_chat where live_id = p_live and user_id = p_target; end if;
  return jsonb_build_object('session', x.session_id, 'mids', (select coalesce(jsonb_agg(t->>'mid'), '[]'::jsonb) from jsonb_array_elements(x.sent) t) || case when p_remove then x.got else '[]'::jsonb end);
end $function$;

CREATE OR REPLACE FUNCTION public.wc70_start(p_user uuid, p_title text, p_public boolean, p_voice boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  insert into public.wc70_lives (host_id, title, is_public, voice, pinned) values (p_user, t, p_public, p_voice, public.wc82_auto_pin(p_user)) returning id into lid;
  insert into public.wc70_people (live_id, user_id, role) values (lid, p_user, 'stage');
  return lid;
end $function$;

CREATE OR REPLACE FUNCTION public.wc71_extras(p_user uuid, p_live uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'slow', l.slow_seconds, 'sounds', l.allow_sounds, 'movie', l.movie_night,
    'glow', (select jsonb_object_agg(g.user_id, g.color) from public.wc70_people x join public.wc71_glow g on g.user_id = x.user_id where x.live_id = l.id and x.role = 'stage'),
    -- Who invited you up, while you can still go.
    'up', case when public.wc72_may_step_up(p_user, l.id) and not exists (select 1 from public.wc70_people x where x.live_id = l.id and x.user_id = p_user and x.role = 'stage')
      then coalesce((select b.username from public.wc72_invites i join public.profiles b on b.id = i.by_id where i.live_id = l.id and i.user_id = p_user and i.status = 'yes'), (select h.username from public.profiles h where h.id = l.host_id)) end,
    'back', (select x.was_up from public.wc70_people x where x.live_id = l.id and x.user_id = p_user),
    -- The owner is in here. Shown to everybody.
    'boss', (select b.username from public.wc70_people x join public.profiles b on b.id = x.user_id where x.live_id = l.id and x.user_id <> l.host_id and x.role <> 'removed' and x.beat_at > now() - interval '15 seconds' and public.wc70_is_owner(x.user_id) limit 1),
    -- Everybody who runs the app and is in here, so two of them can be announced at once.
    'bosses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'username', b.username) order by b.username) from public.wc70_people x join public.profiles b on b.id = x.user_id where x.live_id = l.id and x.user_id <> l.host_id and x.role <> 'removed' and x.beat_at > now() - interval '15 seconds' and public.wc70_is_owner(x.user_id)), '[]'::jsonb),
    'invites', case when l.host_id = p_user or public.wc70_is_owner(p_user) then coalesce((select jsonb_agg(jsonb_build_object('user_id', i.user_id, 'username', u.username, 'avatar_url', u.avatar_url, 'by', b.username) order by i.created_at)
      from public.wc72_invites i join public.profiles u on u.id = i.user_id and not u.suspended join public.profiles b on b.id = i.by_id where i.live_id = l.id and i.status = 'wait' and not public.wc67_blocked(p_user, i.user_id)), '[]'::jsonb) end,
    'pinned', (select jsonb_build_object('id', c.id, 'username', u.username, 'body', c.body) from public.wc70_chat c join public.profiles u on u.id = c.user_id and not u.suspended
      where c.id = l.pinned_chat and not public.wc67_blocked(p_user, c.user_id)),
    'vote', (select jsonb_build_object('id', v.id, 'kind', v.kind, 'question', v.question, 'options', v.options, 'by', v.started_by, 'username', u.username,
        'open', v.ends_at > now(), 'seconds', greatest(0, ceil(extract(epoch from v.ends_at - now())))::int,
        'mine', (select b.choice from public.wc71_ballots b where b.vote_id = v.id and b.user_id = p_user),
        'counts', (select jsonb_agg((select count(*) from public.wc71_ballots b where b.vote_id = v.id and b.choice = i) order by i) from generate_series(0, jsonb_array_length(v.options) - 1) i))
      from public.wc71_votes v join public.profiles u on u.id = v.started_by
      where v.live_id = l.id and v.ends_at > now() - interval '12 seconds' order by v.created_at desc limit 1))
  from public.wc70_lives l where l.id = p_live;
$function$;

-- @change, who the owner asked for on 2026-12-23. Kept by account, so a new username doesn't lose it.
insert into public.wc82_co_owners (user_id, called) select id, 'jaedn' from public.profiles where username = 'change' on conflict (user_id) do nothing;
