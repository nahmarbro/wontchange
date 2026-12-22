-- Profile eras (save a whole look and wear it again) and the group quote wall.
-- Additive only: 2 new tables and new functions. No existing table, row or policy is changed.
-- Neither primary key joins two other tables, so the API can't mistake these for join tables (see the wc67_then_now incident).

-- A saved look. It only ever copies what is already on the profile, so everything in it has been safety-checked before.
create table if not exists public.wc68_eras (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  is_public boolean not null default true,
  avatar_url text,
  background_path text,
  theme_bg text not null, theme_fg text not null, theme_accent text not null, theme_card text not null,
  music_path text,
  music_title text not null default '',
  link_provider text,
  link_url text,
  mood text, playing text, accent text,
  layout text not null default 'grid',
  staff_scheme jsonb,
  created_at timestamptz not null default now()
);
create index if not exists wc68_eras_user on public.wc68_eras (user_id, created_at desc);
alter table public.wc68_eras enable row level security;
revoke all on public.wc68_eras from public, anon, authenticated;
grant all on public.wc68_eras to service_role;

create or replace function public.wc68_save_era(p_user uuid, p_name text, p_public boolean) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := btrim(coalesce(p_name, '')); eid uuid;
begin
  perform public.wc67_assert_user(p_user);
  perform pg_advisory_xact_lock(hashtextextended('wc68:' || p_user::text, 0));
  if char_length(n) not between 1 and 30 then raise exception 'Name this era (up to 30 characters)'; end if;
  if (select count(*) from public.wc68_eras where user_id = p_user) >= 12 then raise exception 'You can keep 12 eras. Delete one first'; end if;
  if exists (select 1 from public.wc68_eras where user_id = p_user and lower(name) = lower(n)) then raise exception 'You already have an era with that name'; end if;
  insert into public.wc68_eras (user_id, name, is_public, avatar_url, background_path, theme_bg, theme_fg, theme_accent, theme_card,
    music_path, music_title, link_provider, link_url, mood, playing, accent, layout, staff_scheme)
  select p.id, n, coalesce(p_public, true), p.avatar_url, p.background_path, p.theme_bg, p.theme_fg, p.theme_accent, p.theme_card,
    -- Songs still waiting for a moderator, or removed by one, are never saved.
    case when p.music_status = 'approved' then p.music_path end, case when p.music_status = 'approved' then p.music_title else '' end,
    l.provider, l.url, s.mood, s.playing, s.accent, coalesce(s.layout, 'grid'),
    (select to_jsonb(a) - 'user_id' - 'updated_at' from public.wc5_staff_appearance a where a.user_id = p.id)
  from public.profiles p
  left join public.wc66_profile_music_links l on l.user_id = p.id
  left join public.wc65_profile_style s on s.user_id = p.id
  where p.id = p_user
  returning id into eid;
  return eid;
end $$;

-- Put a saved look back on. Username, display name, bio and posts are never touched.
create or replace function public.wc68_wear_era(p_user uuid, p_era uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.wc68_eras; song_ok boolean;
begin
  perform public.wc67_assert_user(p_user);
  select * into e from public.wc68_eras where id = p_era and user_id = p_user;
  if not found then raise exception 'That era is gone'; end if;
  -- A song a moderator has since removed stays removed.
  select e.music_path is not null and not (music_path is not distinct from e.music_path and music_status = 'removed') into song_ok from public.profiles where id = p_user;
  update public.profiles set avatar_url = e.avatar_url, background_path = e.background_path,
    theme_bg = e.theme_bg, theme_fg = e.theme_fg, theme_accent = e.theme_accent, theme_card = e.theme_card,
    music_path = case when song_ok then e.music_path end, music_title = case when song_ok then e.music_title else '' end,
    music_status = case when song_ok then 'approved' else 'none' end
  where id = p_user;
  if e.link_url is null then
    delete from public.wc66_profile_music_links where user_id = p_user;
  else
    insert into public.wc66_profile_music_links (user_id, provider, url) values (p_user, e.link_provider, e.link_url)
    on conflict (user_id) do update set provider = excluded.provider, url = excluded.url, updated_at = now();
  end if;
  insert into public.wc65_profile_style (user_id, mood, playing, accent, layout) values (p_user, e.mood, e.playing, e.accent, e.layout)
  on conflict (user_id) do update set mood = excluded.mood, playing = excluded.playing, accent = excluded.accent, layout = excluded.layout, updated_at = now();
  -- Staff profiles take their colours from the staff scheme, so an era has to bring that back too.
  if public.is_staff(p_user) then
    if e.staff_scheme is null then
      delete from public.wc5_staff_appearance where user_id = p_user;
    else
      insert into public.wc5_staff_appearance (user_id, scheme_id, background, foreground, card, accent)
      values (p_user, e.staff_scheme->>'scheme_id', e.staff_scheme->>'background', e.staff_scheme->>'foreground', e.staff_scheme->>'card', e.staff_scheme->>'accent')
      on conflict (user_id) do update set scheme_id = excluded.scheme_id, background = excluded.background, foreground = excluded.foreground, card = excluded.card, accent = excluded.accent, updated_at = now();
    end if;
  end if;
end $$;

create or replace function public.wc68_set_era(p_user uuid, p_era uuid, p_public boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  update public.wc68_eras set is_public = p_public where id = p_era and user_id = p_user;
  if not found then raise exception 'That era is gone'; end if;
end $$;

create or replace function public.wc68_delete_era(p_user uuid, p_era uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  delete from public.wc68_eras where id = p_era and (user_id = p_user or public.is_staff(p_user));
  if not found then raise exception 'That era is gone'; end if;
end $$;

-- When a moderator removes a profile song, take it out of that person's eras as well.
create or replace function public.wc68_drop_song(p_user uuid, p_path text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc68_eras set music_path = null, music_title = '' where user_id = p_user and music_path = p_path;
$$;

create or replace function public.wc68_list_eras(p_owner uuid, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(e) - 'user_id' order by e.created_at desc), '[]'::jsonb)
  from public.wc68_eras e join public.profiles p on p.id = e.user_id and not p.suspended
  where e.user_id = p_owner and (e.is_public or e.user_id = p_viewer)
    and (p_viewer is null or p_viewer = p_owner or not public.wc3_are_blocked(p_viewer, p_owner));
$$;

do $$ declare f text; begin
  foreach f in array array['wc68_save_era(uuid,text,boolean)', 'wc68_wear_era(uuid,uuid)', 'wc68_set_era(uuid,uuid,boolean)',
    'wc68_delete_era(uuid,uuid)', 'wc68_drop_song(uuid,text)', 'wc68_list_eras(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- Quote wall. It points at the real message, so deleting the message also takes it off the wall.
create table if not exists public.wc68_quotes (
  message_id uuid primary key references public.wc3_messages(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  saved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists wc68_quotes_chat on public.wc68_quotes (chat_id, created_at desc);
create index if not exists wc68_quotes_saved_by on public.wc68_quotes (saved_by);
alter table public.wc68_quotes enable row level security;
revoke all on public.wc68_quotes from public, anon, authenticated;
grant select on public.wc68_quotes to authenticated;
grant all on public.wc68_quotes to service_role;
drop policy if exists wc68_quotes_read on public.wc68_quotes;
create policy wc68_quotes_read on public.wc68_quotes for select to authenticated using (public.wc3_is_member(chat_id));

-- Any member can add a quote. The person quoted, whoever saved it, and the group's creator and moderators can take it down.
create or replace function public.wc68_quote(p_message uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); m record;
begin
  perform public.wc61_assert_active();
  select x.id, x.chat_id, x.sender_id, x.body, c.kind into m from public.wc3_messages x join public.wc3_chats c on c.id = x.chat_id where x.id = p_message;
  if not found or me is null or not public.wc61_member_exists(m.chat_id, me) then raise exception 'Message unavailable'; end if;
  if m.kind <> 'group' then raise exception 'The quote wall is for group chats'; end if;
  if p_on then
    if btrim(coalesce(m.body, '')) = '' then raise exception 'Only messages with words can go on the wall'; end if;
    if (select count(*) from public.wc68_quotes where chat_id = m.chat_id) >= 200 then raise exception 'The wall is full (200). Take one down first'; end if;
    insert into public.wc68_quotes (message_id, chat_id, saved_by) values (m.id, m.chat_id, me) on conflict do nothing;
  else
    delete from public.wc68_quotes where message_id = m.id and (saved_by = me or m.sender_id = me or public.wc65_can_pin(m.chat_id));
    if not found then raise exception 'You can''t take that one down'; end if;
  end if;
end $$;
revoke all on function public.wc68_quote(uuid, boolean) from public, anon;
grant execute on function public.wc68_quote(uuid, boolean) to authenticated;
