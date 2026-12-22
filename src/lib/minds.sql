-- "Won't change" pins, Change my mind takes, and Then vs. now answers.
-- Additive only: 3 new tables and new functions. No existing table, row or policy is changed.
-- Nothing here can be called by a browser. The server functions in minds.functions.ts safety-check the text first,
-- then call these with the service role and the signed-in person's id, so the safety check can't be skipped.
create table if not exists public.wc67_takes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('pin', 'open')),
  body text not null check (char_length(btrim(body)) between 1 and 160),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  changed_by uuid references public.profiles(id) on delete set null,
  winning_argument uuid,
  check (ended_at is null or ended_at >= created_at),
  check (changed_by is null or (kind = 'open' and changed_by <> user_id))
);
create unique index if not exists wc67_one_live_pin on public.wc67_takes (user_id) where kind = 'pin' and ended_at is null;
create index if not exists wc67_takes_user on public.wc67_takes (user_id, created_at desc);
create index if not exists wc67_takes_open on public.wc67_takes (created_at desc) where kind = 'open';
create index if not exists wc67_takes_changed_by on public.wc67_takes (changed_by) where changed_by is not null;

create table if not exists public.wc67_arguments (
  id uuid primary key default gen_random_uuid(),
  take_id uuid not null references public.wc67_takes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 280),
  created_at timestamptz not null default now()
);
create index if not exists wc67_arguments_take on public.wc67_arguments (take_id, created_at);
create index if not exists wc67_arguments_user on public.wc67_arguments (user_id);
alter table public.wc67_takes drop constraint if exists wc67_takes_winning_argument_fkey;
alter table public.wc67_takes add constraint wc67_takes_winning_argument_fkey
  foreign key (winning_argument) references public.wc67_arguments(id) on delete set null;

-- Keep the separate id as the primary key. A key made of only the post and profile links makes the API see this as a
-- posts<->profiles join table, and then every read of posts with their author fails (HTTP 300).
create table if not exists public.wc67_then_now (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  answer text not null check (answer in ('same', 'changed')),
  now_text text check (now_text is null or char_length(btrim(now_text)) between 1 and 160),
  created_at timestamptz not null default now(),
  constraint wc67_then_now_user_post unique (user_id, post_id),
  check ((answer = 'changed') = (now_text is not null))
);
create index if not exists wc67_then_now_post on public.wc67_then_now (post_id);

alter table public.wc67_takes enable row level security;
alter table public.wc67_arguments enable row level security;
alter table public.wc67_then_now enable row level security;
revoke all on public.wc67_takes, public.wc67_arguments, public.wc67_then_now from public, anon, authenticated;
grant all on public.wc67_takes, public.wc67_arguments, public.wc67_then_now to service_role;

-- True if either person blocked the other. The app's own wc3_are_blocked() only answers for the signed-in person making the
-- request, so it always says "no" to the service role; everything the server calls has to use this one.
create or replace function public.wc67_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc3_blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a));
$$;
revoke all on function public.wc67_blocked(uuid, uuid) from public, anon, authenticated;
grant execute on function public.wc67_blocked(uuid, uuid) to service_role;

create or replace function public.wc67_assert_user(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_user is null or not exists (select 1 from public.profiles where id = p_user and not suspended) then
    raise exception 'An active profile is required';
  end if;
end $$;

-- Lock in a new pin (ending the old one), or pass null to just end the current pin.
create or replace function public.wc67_set_pin(p_user uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b text := nullif(btrim(coalesce(p_body, '')), '');
begin
  perform public.wc67_assert_user(p_user);
  perform pg_advisory_xact_lock(hashtextextended('wc67:' || p_user::text, 0));
  if b is not null then
    if char_length(b) > 160 then raise exception 'Keep it to 160 characters'; end if;
    if exists (select 1 from public.wc67_takes where user_id = p_user and kind = 'pin' and ended_at is null and body = b) then
      raise exception 'That is already locked in';
    end if;
    if (select count(*) from public.wc67_takes where user_id = p_user and kind = 'pin' and created_at > now() - interval '1 day') >= 5 then
      raise exception 'You''ve changed this 5 times today. Try again tomorrow';
    end if;
  end if;
  update public.wc67_takes set ended_at = now() where user_id = p_user and kind = 'pin' and ended_at is null;
  if b is not null then insert into public.wc67_takes (user_id, kind, body) values (p_user, 'pin', b); end if;
end $$;

create or replace function public.wc67_open_take(p_user uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare b text := btrim(coalesce(p_body, '')); tid uuid;
begin
  perform public.wc67_assert_user(p_user);
  perform pg_advisory_xact_lock(hashtextextended('wc67:' || p_user::text, 0));
  if char_length(b) not between 1 and 160 then raise exception 'Write a take of up to 160 characters'; end if;
  if (select count(*) from public.wc67_takes where user_id = p_user and kind = 'open' and ended_at is null) >= 3 then
    raise exception 'You can have 3 open takes at once. Settle one first';
  end if;
  if (select count(*) from public.wc67_takes where user_id = p_user and kind = 'open' and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That''s enough takes for today. Try again tomorrow';
  end if;
  insert into public.wc67_takes (user_id, kind, body) values (p_user, 'open', b) returning id into tid;
  return tid;
end $$;

create or replace function public.wc67_argue(p_user uuid, p_take uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare b text := btrim(coalesce(p_body, '')); t public.wc67_takes; aid uuid;
begin
  perform public.wc67_assert_user(p_user);
  if char_length(b) not between 1 and 280 then raise exception 'Write up to 280 characters'; end if;
  select * into t from public.wc67_takes where id = p_take and kind = 'open' for update;
  if not found or public.wc67_blocked(p_user, t.user_id)
     or not exists (select 1 from public.profiles where id = t.user_id and not suspended) then
    raise exception 'Take unavailable';
  end if;
  if t.ended_at is not null then raise exception 'This take is already settled'; end if;
  if t.user_id = p_user then raise exception 'You can''t argue with your own take'; end if;
  if (select count(*) from public.wc67_arguments where take_id = p_take and user_id = p_user) >= 2 then
    raise exception 'You get 2 tries per take';
  end if;
  if (select count(*) from public.wc67_arguments where take_id = p_take) >= 100 then raise exception 'This take is full'; end if;
  insert into public.wc67_arguments (take_id, user_id, body) values (p_take, p_user, b) returning id into aid;
  return aid;
end $$;

-- Settle your own take: with an argument, that person changed your mind; without one, you stood by it.
create or replace function public.wc67_settle(p_user uuid, p_take uuid, p_argument uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.wc67_takes; arguer uuid;
begin
  perform public.wc67_assert_user(p_user);
  select * into t from public.wc67_takes where id = p_take and kind = 'open' and user_id = p_user for update;
  if not found then raise exception 'Only the person who posted a take can settle it'; end if;
  if t.ended_at is not null then raise exception 'This take is already settled'; end if;
  if p_argument is not null then
    select user_id into arguer from public.wc67_arguments where id = p_argument and take_id = p_take;
    if arguer is null then raise exception 'That reply is gone'; end if;
  end if;
  update public.wc67_takes set ended_at = now(), changed_by = arguer, winning_argument = p_argument where id = p_take;
end $$;

-- The author can delete their own words, a take's author can clear replies under it, and staff can remove anything.
create or replace function public.wc67_remove(p_user uuid, p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  perform public.wc67_assert_user(p_user);
  if p_kind = 'take' then
    delete from public.wc67_takes where id = p_id and (user_id = p_user or public.is_staff(p_user));
  elsif p_kind = 'argument' then
    delete from public.wc67_arguments a using public.wc67_takes t
      where a.id = p_id and t.id = a.take_id and (a.user_id = p_user or t.user_id = p_user or public.is_staff(p_user));
  else raise exception 'Nothing to remove'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'You can''t remove that'; end if;
end $$;

-- One old post of yours (30+ days, public, with a caption) that you haven't answered yet.
create or replace function public.wc67_then_now_next(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('post_id', p.id, 'caption', p.caption, 'created_at', p.created_at)
  from public.posts p
  where p.user_id = p_user and p.kind = 'post' and p.status = 'published' and p.audience = 'public' and p.expires_at is null
    and btrim(p.caption) <> '' and p.created_at < now() - interval '30 days'
    and not exists (select 1 from public.wc67_then_now x where x.user_id = p_user and x.post_id = p.id)
    -- At most one question a day.
    and not exists (select 1 from public.wc67_then_now x where x.user_id = p_user and x.created_at > now() - interval '20 hours')
  order by md5(p.id::text || (now() at time zone 'utc')::date::text) limit 1;
$$;

create or replace function public.wc67_then_now_answer(p_user uuid, p_post uuid, p_now text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b text := nullif(btrim(coalesce(p_now, '')), '');
begin
  perform public.wc67_assert_user(p_user);
  if not exists (select 1 from public.posts where id = p_post and user_id = p_user and kind = 'post' and status = 'published'
                 and created_at < now() - interval '30 days') then
    raise exception 'That post can''t be answered';
  end if;
  insert into public.wc67_then_now (user_id, post_id, answer, now_text)
  values (p_user, p_post, case when b is null then 'same' else 'changed' end, b)
  on conflict (user_id, post_id) do update set answer = excluded.answer, now_text = excluded.now_text, created_at = now();
end $$;

-- Everything a profile shows, in one request (the free database plan has few connections).
create or replace function public.wc67_profile(p_owner uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when not exists (select 1 from public.profiles where id = p_owner and not suspended) then null else jsonb_build_object(
    'pin', (select jsonb_build_object('id', id, 'body', body, 'created_at', created_at)
            from public.wc67_takes where user_id = p_owner and kind = 'pin' and ended_at is null),
    'past', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'body', body, 'created_at', created_at, 'ended_at', ended_at) order by ended_at desc)
            from (select * from public.wc67_takes where user_id = p_owner and kind = 'pin' and ended_at is not null order by ended_at desc limit 5) t), '[]'::jsonb),
    -- Counts people, not takes, so two friends can't trade wins to push the number up.
    'minds_changed', (select count(distinct t.user_id) from public.wc67_takes t join public.profiles o on o.id = t.user_id and not o.suspended where t.changed_by = p_owner),
    'then_now', coalesce((select jsonb_agg(jsonb_build_object('post_id', x.post_id, 'then_text', x.caption, 'then_at', x.post_at, 'answer', x.answer, 'now_text', x.now_text, 'now_at', x.created_at) order by x.created_at desc)
            from (select n.*, p.caption, p.created_at as post_at from public.wc67_then_now n
                  join public.posts p on p.id = n.post_id and p.status = 'published' and p.audience = 'public'
                  where n.user_id = p_owner order by n.created_at desc limit 3) x), '[]'::jsonb)
  ) end;
$$;

-- The 30 newest takes with their replies, leaving out paused accounts and anyone blocked either way.
create or replace function public.wc67_list(p_viewer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'body', t.body, 'created_at', t.created_at, 'ended_at', t.ended_at, 'winning_argument', t.winning_argument, 'changed', t.changed_by is not null,
    'author', jsonb_build_object('id', o.id, 'username', o.username, 'display_name', o.display_name, 'avatar_url', o.avatar_url),
    'arguments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'created_at', a.created_at,
        'author', jsonb_build_object('id', w.id, 'username', w.username, 'display_name', w.display_name, 'avatar_url', w.avatar_url)) order by a.created_at)
      from public.wc67_arguments a join public.profiles w on w.id = a.user_id and not w.suspended
      where a.take_id = t.id and (w.id = p_viewer or not public.wc67_blocked(p_viewer, w.id))), '[]'::jsonb)
  ) order by t.created_at desc), '[]'::jsonb)
  from (select k.* from public.wc67_takes k join public.profiles q on q.id = k.user_id and not q.suspended
        where k.kind = 'open' and (k.user_id = p_viewer or not public.wc67_blocked(p_viewer, k.user_id))
        order by k.created_at desc limit 30) t
  join public.profiles o on o.id = t.user_id;
$$;

do $$ declare f text; begin
  foreach f in array array['wc67_assert_user(uuid)', 'wc67_set_pin(uuid,text)', 'wc67_open_take(uuid,text)', 'wc67_argue(uuid,uuid,text)',
    'wc67_settle(uuid,uuid,uuid)', 'wc67_remove(uuid,text,uuid)', 'wc67_then_now_next(uuid)', 'wc67_then_now_answer(uuid,uuid,text)',
    'wc67_profile(uuid)', 'wc67_list(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
