-- Your look, the daily drop, and server battles. Additive only: 2 new tables and new functions. Runs after live-games.sql and servers.sql.

-- ===== Your look: how your name, picture and messages show up for everybody, and your own app color =====
create table if not exists public.wc97_looks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  name text not null default 'plain' check (name in ('plain', 'bold', 'gothic', 'pixel', 'glow')),
  frame text not null default 'none' check (frame in ('none', 'chrome', 'square', 'film', 'halo')),
  bubble text not null default 'plain' check (bubble in ('plain', 'round', 'tail', 'box', 'leaf')),
  color text check (color ~ '^#[0-9a-f]{6}$'),
  app_color text check (app_color ~ '^#[0-9a-f]{6}$'),
  rows text[] not null default '{pin,highlights,eras}' check (rows <@ array['pin', 'highlights', 'eras'] and cardinality(rows) = 3),
  tab text not null default 'posts' check (tab in ('posts', 'pins', 'boards', 'guestbook'))
);
-- Everybody's app draws these, so it only has the people who changed something. App colors stay private.
create or replace function public.wc97_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.user_id, 'name', l.name, 'frame', l.frame, 'bubble', l.bubble, 'color', l.color, 'rows', l.rows, 'tab', l.tab)), '[]'::jsonb)
  from public.wc97_looks l join public.profiles u on u.id = l.user_id and not u.suspended;
$$;
create or replace function public.wc97_mine() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('app_color', (select l.app_color from public.wc97_looks l where l.user_id = auth.uid()), 'chrome', coalesce((select s.chrome from public.wc96_streaks s where s.user_id = auth.uid()), false) or public.wc70_is_owner(auth.uid()))
  where auth.uid() is not null;
$$;
create or replace function public.wc97_set(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if p->>'frame' = 'chrome' and not (public.wc97_mine()->>'chrome')::boolean then raise exception 'Win 5 games in one week to unlock chrome'; end if;
  if p ? 'rows' and (select count(distinct r) from jsonb_array_elements_text(p->'rows') r) <> 3 then raise exception 'That order doesn''t work'; end if;
  insert into public.wc97_looks (user_id) values (me) on conflict do nothing;
  update public.wc97_looks set name = coalesce(p->>'name', name), frame = coalesce(p->>'frame', frame), bubble = coalesce(p->>'bubble', bubble), tab = coalesce(p->>'tab', tab),
    color = case when p ? 'color' then lower(p->>'color') else color end, app_color = case when p ? 'app_color' then lower(p->>'app_color') else app_color end,
    rows = case when p ? 'rows' then array(select jsonb_array_elements_text(p->'rows')) else rows end
  where user_id = me;
end $$;

-- ===== Daily drop: one theme and one photo each a day. You see everybody else's once yours is in =====
create table if not exists public.wc98_drops (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  photo_path text not null unique,
  created_at timestamptz not null default now(),
  unique (day, user_id)
);
create index if not exists wc98_drops_user on public.wc98_drops (user_id);
create or replace function public.wc98_today(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare d date := (now() at time zone 'utc')::date; mine public.wc98_drops;
begin
  perform public.wc67_assert_user(p_user);
  select * into mine from public.wc98_drops where day = d and user_id = p_user;
  return jsonb_build_object('day', d, 'mine', mine.id, 'count', (select count(*) from public.wc98_drops x join public.profiles u on u.id = x.user_id and not u.suspended where x.day = d),
    'drops', case when mine.id is not null then (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'user_id', q.user_id, 'username', q.username, 'photo', q.photo_path, 'mine', q.user_id = p_user, 'can_remove', q.user_id = p_user or public.is_staff(p_user)) order by q.user_id = p_user desc, q.created_at desc), '[]'::jsonb)
      from (select x.*, u.username from public.wc98_drops x join public.profiles u on u.id = x.user_id and not u.suspended where x.day = d and not public.wc67_blocked(p_user, x.user_id) order by x.created_at desc limit 60) q) end);
end $$;
create or replace function public.wc98_used(p_path text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$ select exists (select 1 from public.wc98_drops where photo_path = p_path); $$;
create or replace function public.wc98_drop(p_user uuid, p_day date, p_path text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if p_day <> (now() at time zone 'utc')::date then raise exception 'That drop just ended. There''s a new one now'; end if;
  if exists (select 1 from public.wc98_drops where day = p_day and user_id = p_user) then raise exception 'You already dropped today'; end if;
  if p_path is not null then insert into public.wc98_drops (day, user_id, photo_path) values (p_day, p_user, p_path); end if;
end $$;
create or replace function public.wc98_remove(p_user uuid, p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare gone text;
begin
  perform public.wc67_assert_user(p_user);
  delete from public.wc98_drops where id = p_id and (user_id = p_user or public.is_staff(p_user)) returning photo_path into gone;
  return gone;
end $$;

-- ===== Server battles: every week the open servers are paired up =====
-- A message is 1 point and a photo is 3, up to 20 a day from each member, so nobody wins it by themselves.
create or replace function public.wc99_points(p_server uuid, p_from timestamptz) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(q.n), 0)::bigint from (select least(20, sum(case when m.photo_path is not null then 3 else 1 end)) as n
    from public.wc91_messages m join public.wc91_channels c on c.id = m.channel_id where c.server_id = p_server and not m.removed and m.created_at >= p_from and m.created_at < p_from + interval '7 days'
    group by m.user_id, (m.created_at at time zone 'utc')::date) q;
$$;
create or replace function public.wc99_week(p_back int default 0) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with wk as (select (date_trunc('week', now() at time zone 'utc') - make_interval(weeks => least(greatest(p_back, 0), 1))) at time zone 'utc' as start),
  -- Servers that were there when the week began, in a new order every week. An odd one out sits this week out.
  line as (select s.id, row_number() over (order by md5(s.id::text || wk.start::text)) - 1 as n from public.wc91_servers s, wk where s.status = 'open' and s.created_at < greatest(wk.start, least(now(), wk.start + interval '1 day'))),
  side as (select l.n, jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'color', s.color, 'points', public.wc99_points(s.id, wk.start), 'joined', exists (select 1 from public.wc91_members m where m.server_id = s.id and m.user_id = auth.uid())) as s
    from line l join public.wc91_servers s on s.id = l.id, wk where not public.wc91_banned(auth.uid(), s.id))
  select jsonb_build_object('ends', (select start + interval '7 days' from wk), 'battles', coalesce((select jsonb_agg(jsonb_build_object('a', a.s, 'b', b.s) order by ((a.s->>'joined')::boolean or (b.s->>'joined')::boolean) desc, (a.s->>'points')::int + (b.s->>'points')::int desc, a.n)
    from side a join side b on b.n = a.n + 1 where a.n % 2 = 0), '[]'::jsonb))
  where auth.uid() is not null;
$$;

do $$ declare t text; f record; begin
  foreach t in array array['wc97_looks', 'wc98_drops'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^wc9[789]_' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname = 'wc97_list' then execute format('grant execute on function %s to anon, authenticated', f.sig);
    elsif f.proname in ('wc97_mine', 'wc97_set', 'wc99_week') then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.proname like 'wc98\_%' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
