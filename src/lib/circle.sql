-- Your Circle: people you're really close with, which both of you agree to. And invite links, so people know who brought them.
-- Needs user_follows, wc3_blocks, wc3_chats/wc3_messages and wc61_notifications. Nothing here is readable straight from a table.

create table if not exists public.wc90_circle (
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid not null references public.profiles(id) on delete cascade,
  asked_by uuid not null references public.profiles(id) on delete cascade,
  since timestamptz,                                   -- empty while they're still being asked
  created_at timestamptz not null default now(),
  primary key (a, b), check (a < b), check (asked_by in (a, b))
);
create index if not exists wc90_circle_b on public.wc90_circle (b);
create index if not exists wc90_circle_asked on public.wc90_circle (asked_by);
create table if not exists public.wc90_codes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  code text not null unique default substr(md5(gen_random_uuid()::text), 1, 10)
);
create table if not exists public.wc90_invited (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  by_id uuid not null references public.profiles(id) on delete cascade,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  check (user_id <> by_id)
);
create index if not exists wc90_invited_by on public.wc90_invited (by_id);
alter table public.wc90_circle enable row level security;
alter table public.wc90_codes enable row level security;
alter table public.wc90_invited enable row level security;
revoke all on public.wc90_circle, public.wc90_codes, public.wc90_invited from public, anon, authenticated;
grant all on public.wc90_circle, public.wc90_codes, public.wc90_invited to service_role;

alter table public.wc61_notifications drop constraint if exists wc61_notifications_kind_check;
alter table public.wc61_notifications add constraint wc61_notifications_kind_check check (kind in ('comment', 'follow', 'like', 'message', 'group_invite', 'live', 'plan', 'guestbook', 'letter', 'capsule', 'chain', 'invite', 'circle_ask', 'circle_yes', 'joined'));

create or replace function public.wc90_person(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', id, 'username', username, 'name', coalesce(nullif(display_name, ''), username), 'avatar_url', avatar_url) from public.profiles where id = p_user and not suspended;
$$;

-- Days in a row that you both wrote to each other. Today doesn't break it until it's over.
create or replace function public.wc90_streak(p_a uuid, p_b uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  with days as (
    select (m.created_at at time zone 'utc')::date as d from public.wc3_messages m join public.wc3_chats c on c.id = m.chat_id
    where c.kind = 'direct' and c.direct_key = least(p_a::text, p_b::text) || ':' || greatest(p_a::text, p_b::text) and m.sender_id in (p_a, p_b) and m.created_at > now() - interval '366 days'
    group by 1 having count(distinct m.sender_id) = 2),
  runs as (select d, d - (row_number() over (order by d))::int as run from days)
  select coalesce((select count(*)::int from runs where run = (select run from runs order by d desc limit 1)
    and (select max(d) from runs) >= (now() at time zone 'utc')::date - 1), 0);
$$;

create or replace function public.wc90_note(p_to uuid, p_from uuid, p_kind text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.wc61_notifications (recipient_id, actor_id, kind, source_key) values (p_to, p_from, p_kind, p_kind || ':' || p_from || ':' || p_to)
    on conflict (source_key) do update set created_at = now(), read_at = null;
$$;

create or replace function public.wc90_home() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); mine text;
begin
  perform public.wc61_assert_active();
  insert into public.wc90_codes (user_id) values (me) on conflict do nothing;
  select code into mine from public.wc90_codes where user_id = me;
  return jsonb_build_object('code', mine,
    'circle', (select coalesce(jsonb_agg(public.wc90_person(x.other) || jsonb_build_object('since', x.since, 'streak', public.wc90_streak(me, x.other)) order by x.since), '[]'::jsonb)
      from (select case when a = me then b else a end as other, since from public.wc90_circle where me in (a, b) and since is not null) x where public.wc90_person(x.other) is not null),
    'asks', (select coalesce(jsonb_agg(public.wc90_person(asked_by) order by created_at desc), '[]'::jsonb) from public.wc90_circle where me in (a, b) and since is null and asked_by <> me and public.wc90_person(asked_by) is not null),
    'sent', (select coalesce(jsonb_agg(public.wc90_person(x.other) order by x.created_at desc), '[]'::jsonb)
      from (select case when a = me then b else a end as other, created_at from public.wc90_circle where asked_by = me and since is null) x where public.wc90_person(x.other) is not null),
    'brought', (select coalesce(jsonb_agg(public.wc90_person(user_id) order by created_at desc), '[]'::jsonb) from public.wc90_invited where by_id = me and public.wc90_person(user_id) is not null),
    'by', (select public.wc90_person(by_id) from public.wc90_invited where user_id = me),
    'hidden', coalesce((select hidden from public.wc90_invited where user_id = me), false));
end $$;

-- What a profile shows about you two. Circles themselves are never shown to anybody else.
create or replace function public.wc90_with(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'state', case when c.a is null then case when public.wc3_mutual(auth.uid(), p_user) then 'can_ask' else 'none' end when c.since is not null then 'in' when c.asked_by = auth.uid() then 'sent' else 'asked' end,
    'since', c.since, 'streak', case when c.since is not null then public.wc90_streak(auth.uid(), p_user) else 0 end,
    'by', (select public.wc90_person(i.by_id) from public.wc90_invited i where i.user_id = p_user and not i.hidden and not public.wc67_blocked(auth.uid(), i.by_id)),
    'brought', (select count(*) from public.wc90_invited i join public.profiles u on u.id = i.user_id and not u.suspended where i.by_id = p_user))
  from (select 1) one left join public.wc90_circle c on c.a = least(auth.uid(), p_user) and c.b = greatest(auth.uid(), p_user)
  where auth.uid() is not null and p_user is not null and not public.wc67_blocked(auth.uid(), p_user);
$$;

-- Ask somebody, or say yes if they already asked you.
create or replace function public.wc90_ask(p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.wc90_circle;
begin
  perform public.wc61_assert_active();
  if p_user = me or public.wc90_person(p_user) is null or public.wc67_blocked(me, p_user) then raise exception 'You can''t ask them'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wc90:' || least(me, p_user) || greatest(me, p_user), 0));
  select * into c from public.wc90_circle where a = least(me, p_user) and b = greatest(me, p_user);
  if found then
    if c.since is not null or c.asked_by = me then return case when c.since is null then 'sent' else 'in' end; end if;
    perform public.wc90_answer(p_user, true);
    return 'in';
  end if;
  if not public.wc3_mutual(me, p_user) then raise exception 'You both have to follow each other first'; end if;
  if (select count(*) from public.wc90_circle where asked_by = me and since is null) >= 30 then raise exception 'You have a lot of people to hear back from. Wait for some answers first'; end if;
  insert into public.wc90_circle (a, b, asked_by) values (least(me, p_user), greatest(me, p_user), me);
  perform public.wc90_note(p_user, me, 'circle_ask');
  return 'sent';
end $$;

create or replace function public.wc90_answer(p_user uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if p_yes then
    if (select count(*) from public.wc90_circle where me in (a, b) and since is not null) >= 50 then raise exception 'Your Circle is full. It holds 50 people'; end if;
    update public.wc90_circle set since = now() where a = least(me, p_user) and b = greatest(me, p_user) and since is null and asked_by = p_user;
    if not found then raise exception 'They''re not asking anymore'; end if;
    perform public.wc90_note(p_user, me, 'circle_yes');
  else
    -- Saying no is quiet.
    delete from public.wc90_circle where a = least(me, p_user) and b = greatest(me, p_user) and since is null and asked_by = p_user;
  end if;
  update public.wc61_notifications set read_at = coalesce(read_at, now()) where recipient_id = me and source_key = 'circle_ask:' || p_user || ':' || me;
end $$;

-- Leaves, or takes back an ask. Nobody is told.
create or replace function public.wc90_leave(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  delete from public.wc90_circle where a = least(me, p_user) and b = greatest(me, p_user) and (since is not null or asked_by = me);
  delete from public.wc61_notifications where recipient_id = p_user and actor_id = me and kind = 'circle_ask' and read_at is null;
end $$;

-- Circles are for people who follow each other, so unfollowing ends it. Blocking unfollows, so it does too.
create or replace function public.wc90_unfollowed() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.wc90_circle where a = least(old.follower_id, old.following_id) and b = greatest(old.follower_id, old.following_id);
  return old;
end $$;
drop trigger if exists wc90_unfollowed on public.user_follows;
create trigger wc90_unfollowed after delete on public.user_follows for each row execute function public.wc90_unfollowed();

-- Whose link this is. The only thing somebody without an account can ask.
create or replace function public.wc90_who(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc90_person(c.user_id) from public.wc90_codes c where c.code = p_code;
$$;

-- Runs once for a new account. The code travels with the account, because email links often open in a different browser.
-- They follow each other, and the person who invited them asks them into their Circle.
create or replace function public.wc90_claim(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); host uuid;
begin
  perform public.wc61_assert_active();
  select c.user_id into host from public.wc90_codes c join public.profiles u on u.id = c.user_id and not u.suspended where c.code = p_code;
  if host is null or host = me or public.wc67_blocked(me, host) or not exists (select 1 from public.profiles where id = me and created_at > now() - interval '7 days') then return null; end if;
  insert into public.wc90_invited (user_id, by_id) values (me, host) on conflict do nothing;
  if not found then return null; end if;
  insert into public.user_follows (follower_id, following_id) values (me, host), (host, me) on conflict do nothing;
  insert into public.wc90_circle (a, b, asked_by) values (least(me, host), greatest(me, host), host) on conflict do nothing;
  if found then perform public.wc90_note(me, host, 'circle_ask'); end if;
  perform public.wc90_note(host, me, 'joined');
  return public.wc90_person(host);
end $$;

create or replace function public.wc90_hide(p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc90_invited set hidden = p_on where user_id = auth.uid();
end $$;

revoke all on function public.wc90_person(uuid), public.wc90_streak(uuid, uuid), public.wc90_note(uuid, uuid, text), public.wc90_unfollowed(), public.wc90_home(), public.wc90_with(uuid), public.wc90_ask(uuid), public.wc90_answer(uuid, boolean), public.wc90_leave(uuid), public.wc90_who(text), public.wc90_claim(text), public.wc90_hide(boolean) from public, anon, authenticated;
grant execute on function public.wc90_home(), public.wc90_with(uuid), public.wc90_ask(uuid), public.wc90_answer(uuid, boolean), public.wc90_leave(uuid), public.wc90_claim(text), public.wc90_hide(boolean) to authenticated, service_role;
grant execute on function public.wc90_who(text) to anon, authenticated, service_role;
