-- Daily question, custom group reactions (stickers) and duo profiles.
-- Additive only: 4 new tables and new functions. No existing table, row or policy is changed.
-- Every table has its own id as its key, never only links to other tables (that took the feed down once; see AI_HANDOFF.md).

-- ===== Daily question. The question itself comes from the date (src/lib/daily-question.ts); only answers are stored. =====
create table if not exists public.wc69_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (user_id, day)
);
create index if not exists wc69_answers_day on public.wc69_answers (day, created_at desc);

create or replace function public.wc69_answer(p_user uuid, p_day date, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b text := btrim(coalesce(p_body, ''));
begin
  perform public.wc67_assert_user(p_user);
  if p_day <> (now() at time zone 'utc')::date then raise exception 'That question just ended. Here''s the new one'; end if;
  if char_length(b) not between 1 and 200 then raise exception 'Write up to 200 characters'; end if;
  insert into public.wc69_answers (user_id, day, body) values (p_user, p_day, b) on conflict (user_id, day) do nothing;
  if not found then raise exception 'You already answered today'; end if;
end $$;

create or replace function public.wc69_delete_answer(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  delete from public.wc69_answers where id = p_id and (user_id = p_user or public.is_staff(p_user));
  if not found then raise exception 'You can''t remove that'; end if;
end $$;

-- Other people's answers only come back once you have answered. Until then you just get how many there are.
create or replace function public.wc69_today(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with today as (select (now() at time zone 'utc')::date as day),
  seen as (
    select a.id, a.body, a.created_at, p.id as uid, p.username, p.display_name, p.avatar_url,
      exists (select 1 from public.user_follows f where f.follower_id = p_user and f.following_id = p.id) as follows
    from public.wc69_answers a join today t on a.day = t.day join public.profiles p on p.id = a.user_id and not p.suspended
    where p.id = p_user or not public.wc67_blocked(p_user, p.id)
  )
  select jsonb_build_object(
    'day', (select day from today),
    'count', (select count(*) from seen),
    'mine', (select jsonb_build_object('id', id, 'body', body) from seen where uid = p_user),
    'answers', case when exists (select 1 from seen where uid = p_user) then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'body', s.body, 'author', jsonb_build_object('id', s.uid, 'username', s.username, 'display_name', s.display_name, 'avatar_url', s.avatar_url)) order by s.follows desc, s.created_at desc)
      from (select * from seen where uid <> p_user order by follows desc, created_at desc limit 60) s), '[]'::jsonb) end
  );
$$;

-- ===== Group stickers: pictures a group can react with. Files live in the existing private group-pictures bucket. =====
create table if not exists public.wc69_stickers (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 20),
  photo_path text not null check (photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists wc69_stickers_chat on public.wc69_stickers (chat_id, created_at);
create index if not exists wc69_stickers_by on public.wc69_stickers (created_by);

create table if not exists public.wc69_sticker_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.wc3_messages(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  sticker_id uuid not null references public.wc69_stickers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (message_id, sticker_id, user_id)
);
create index if not exists wc69_sticker_reactions_chat on public.wc69_sticker_reactions (chat_id, created_at desc);
create index if not exists wc69_sticker_reactions_sticker on public.wc69_sticker_reactions (sticker_id);
create index if not exists wc69_sticker_reactions_user on public.wc69_sticker_reactions (user_id);

-- Called by the server only after the picture and name pass the safety check.
create or replace function public.wc69_add_sticker(p_user uuid, p_chat uuid, p_name text, p_path text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := btrim(coalesce(p_name, '')); sid uuid;
begin
  perform public.wc67_assert_user(p_user);
  perform 1 from public.wc3_chats where id = p_chat and kind = 'group' for update;
  if not found or not public.wc61_member_exists(p_chat, p_user) then raise exception 'Group unavailable'; end if;
  if split_part(p_path, '/', 1) <> p_user::text then raise exception 'That picture isn''t yours'; end if;
  if char_length(n) not between 1 and 20 then raise exception 'Name it (up to 20 characters)'; end if;
  if (select count(*) from public.wc69_stickers where chat_id = p_chat) >= 12 then raise exception 'A group can have 12 custom reactions. Remove one first'; end if;
  if exists (select 1 from public.wc69_stickers where chat_id = p_chat and lower(name) = lower(n)) then raise exception 'This group already has one with that name'; end if;
  insert into public.wc69_stickers (chat_id, name, photo_path, created_by) values (p_chat, n, p_path, p_user) returning id into sid;
  return sid;
end $$;

-- Whoever made it, the group's creator and its moderators can remove it. Returns the file so the server can delete it.
create or replace function public.wc69_remove_sticker(p_user uuid, p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare path text;
begin
  perform public.wc67_assert_user(p_user);
  delete from public.wc69_stickers s using public.wc3_chats c
  where s.id = p_id and c.id = s.chat_id and public.wc61_member_exists(c.id, p_user)
    and (s.created_by = p_user or c.creator_id = p_user
         or exists (select 1 from public.wc_group_roles g where g.chat_id = c.id and g.user_id = p_user and g.role = 'moderator'))
  returning s.photo_path into path;
  if path is null then raise exception 'You can''t remove that one'; end if;
  return path;
end $$;

create or replace function public.wc69_sticker_react(p_message uuid, p_sticker uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); m record;
begin
  perform public.wc61_assert_active();
  select id, chat_id, sender_id into m from public.wc3_messages where id = p_message;
  if not found or me is null or not public.wc61_member_exists(m.chat_id, me) then raise exception 'Message unavailable'; end if;
  if not exists (select 1 from public.wc69_stickers where id = p_sticker and chat_id = m.chat_id) then raise exception 'That reaction is gone'; end if;
  if p_on then
    if m.sender_id is not null and m.sender_id <> me and public.wc3_are_blocked(me, m.sender_id) then raise exception 'Message unavailable'; end if;
    if (select count(*) from public.wc69_sticker_reactions where message_id = p_message and user_id = me and sticker_id <> p_sticker) >= 4 then
      raise exception 'You can add up to 4 custom reactions to a message';
    end if;
    insert into public.wc69_sticker_reactions (message_id, chat_id, sticker_id, user_id) values (p_message, m.chat_id, p_sticker, me) on conflict do nothing;
  else
    delete from public.wc69_sticker_reactions where message_id = p_message and sticker_id = p_sticker and user_id = me;
  end if;
end $$;

-- ===== Duos: two mutual friends share a page. Nothing is public until the second person says yes. =====
create table if not exists public.wc69_duos (
  id uuid primary key default gen_random_uuid(),
  asked_by uuid not null references public.profiles(id) on delete cascade,
  asked uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  started_at timestamptz,
  created_at timestamptz not null default now(),
  check (asked_by <> asked)
);
create index if not exists wc69_duos_asked_by on public.wc69_duos (asked_by);
create index if not exists wc69_duos_asked on public.wc69_duos (asked);

create or replace function public.wc69_in_duo(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc69_duos where started_at is not null and p_user in (asked_by, asked));
$$;

create or replace function public.wc69_duo_ask(p_user uuid, p_friend uuid, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  perform public.wc67_assert_user(p_user);
  perform pg_advisory_xact_lock(hashtextextended('wc69-duo', 0));
  if char_length(n) not between 1 and 30 then raise exception 'Name your duo (up to 30 characters)'; end if;
  if p_friend is null or p_friend = p_user or not exists (select 1 from public.profiles where id = p_friend and not suspended)
     or public.wc67_blocked(p_user, p_friend) or not public.wc3_mutual(p_user, p_friend) then
    raise exception 'Pick someone you follow who follows you back';
  end if;
  if public.wc69_in_duo(p_user) then raise exception 'You''re already in a duo'; end if;
  if public.wc69_in_duo(p_friend) then raise exception 'They''re already in a duo'; end if;
  if exists (select 1 from public.wc69_duos where asked_by = p_friend and asked = p_user) then raise exception 'They already asked you. Check your profile'; end if;
  -- One open question at a time: asking someone new replaces the last one.
  delete from public.wc69_duos where asked_by = p_user and started_at is null;
  insert into public.wc69_duos (asked_by, asked, name) values (p_user, p_friend, n);
end $$;

create or replace function public.wc69_duo_reply(p_user uuid, p_id uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare d public.wc69_duos;
begin
  perform public.wc67_assert_user(p_user);
  perform pg_advisory_xact_lock(hashtextextended('wc69-duo', 0));
  select * into d from public.wc69_duos where id = p_id and asked = p_user and started_at is null;
  if not found then raise exception 'That request is gone'; end if;
  if not p_yes then delete from public.wc69_duos where id = p_id; return; end if;
  if public.wc69_in_duo(p_user) then raise exception 'You''re already in a duo'; end if;
  if public.wc69_in_duo(d.asked_by) then raise exception 'They''re already in a duo'; end if;
  if public.wc67_blocked(p_user, d.asked_by) or not exists (select 1 from public.profiles where id = d.asked_by and not suspended) then raise exception 'That request is gone'; end if;
  update public.wc69_duos set started_at = now() where id = p_id;
  delete from public.wc69_duos where started_at is null and (asked_by in (p_user, d.asked_by) or asked in (p_user, d.asked_by));
end $$;

-- Either person can leave (or take back a request) at any time. Staff can remove one too.
create or replace function public.wc69_duo_end(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  delete from public.wc69_duos where id = p_id and (p_user in (asked_by, asked) or public.is_staff(p_user));
  if not found then raise exception 'That duo is gone'; end if;
end $$;

-- A live duo, by its id or by one of its people. Hidden while either is paused or if one blocks the other.
create or replace function public.wc69_duo(p_id uuid, p_member uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', d.id, 'name', d.name, 'started_at', d.started_at, 'members', jsonb_build_array(
    jsonb_build_object('id', a.id, 'username', a.username), jsonb_build_object('id', b.id, 'username', b.username)))
  from public.wc69_duos d
  join public.profiles a on a.id = d.asked_by and not a.suspended
  join public.profiles b on b.id = d.asked and not b.suspended
  where d.started_at is not null and (d.id = p_id or p_member in (d.asked_by, d.asked)) and not public.wc67_blocked(d.asked_by, d.asked)
  limit 1;
$$;

create or replace function public.wc69_duo_requests(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'mine', d.asked_by = p_user, 'username', p.username) order by d.created_at desc), '[]'::jsonb)
  from public.wc69_duos d join public.profiles p on p.id = case when d.asked_by = p_user then d.asked else d.asked_by end and not p.suspended
  where d.started_at is null and p_user in (d.asked_by, d.asked) and not public.wc67_blocked(d.asked_by, d.asked);
$$;

-- ===== Who can do what =====
alter table public.wc69_answers enable row level security;
alter table public.wc69_stickers enable row level security;
alter table public.wc69_sticker_reactions enable row level security;
alter table public.wc69_duos enable row level security;
revoke all on public.wc69_answers, public.wc69_stickers, public.wc69_sticker_reactions, public.wc69_duos from public, anon, authenticated;
grant all on public.wc69_answers, public.wc69_stickers, public.wc69_sticker_reactions, public.wc69_duos to service_role;
grant select on public.wc69_sticker_reactions to authenticated;
drop policy if exists wc69_sticker_reactions_read on public.wc69_sticker_reactions;
create policy wc69_sticker_reactions_read on public.wc69_sticker_reactions for select to authenticated using (public.wc3_is_member(chat_id));

do $$ declare f text; begin
  foreach f in array array['wc69_answer(uuid,date,text)', 'wc69_delete_answer(uuid,uuid)', 'wc69_today(uuid)', 'wc69_add_sticker(uuid,uuid,text,text)',
    'wc69_remove_sticker(uuid,uuid)', 'wc69_in_duo(uuid)', 'wc69_duo_ask(uuid,uuid,text)', 'wc69_duo_reply(uuid,uuid,boolean)', 'wc69_duo_end(uuid,uuid)',
    'wc69_duo(uuid,uuid)', 'wc69_duo_requests(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on function public.wc69_sticker_react(uuid, uuid, boolean) from public, anon;
grant execute on function public.wc69_sticker_react(uuid, uuid, boolean) to authenticated;
