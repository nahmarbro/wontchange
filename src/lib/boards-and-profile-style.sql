-- Boards (save posts into named collections) and profile style (mood, now playing, accent, layout).
create table public.wc65_boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index wc65_boards_owner_name on public.wc65_boards (owner_id, lower(btrim(name)));
create table public.wc65_board_posts (
  board_id uuid not null references public.wc65_boards(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (board_id, post_id)
);
create index wc65_board_posts_post on public.wc65_board_posts (post_id);
alter table public.wc65_boards enable row level security;
alter table public.wc65_board_posts enable row level security;
revoke all on public.wc65_boards, public.wc65_board_posts from public, anon, authenticated;
grant select on public.wc65_boards, public.wc65_board_posts to authenticated;
grant select, insert, update, delete on public.wc65_boards, public.wc65_board_posts to service_role;
create policy wc65_boards_own on public.wc65_boards for select to authenticated using (owner_id = auth.uid());
create policy wc65_board_posts_own on public.wc65_board_posts for select to authenticated using (owner_id = auth.uid());

create or replace function public.wc65_create_board(p_name text)
returns uuid language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); bid uuid;
begin
  perform public.wc61_assert_active();
  if me is null then raise exception 'Sign in first'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 40 then raise exception 'Name the board (up to 40 characters)'; end if;
  if (select count(*) from public.wc65_boards where owner_id = me) >= 20 then raise exception 'You can have up to 20 boards'; end if;
  if exists (select 1 from public.wc65_boards where owner_id = me and lower(btrim(name)) = lower(btrim(p_name))) then raise exception 'You already have a board with that name'; end if;
  insert into public.wc65_boards (owner_id, name) values (me, btrim(p_name)) returning id into bid;
  return bid;
end $fn$;

create or replace function public.wc65_board_save(p_board uuid, p_post uuid, p_on boolean)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc65_boards where id = p_board and owner_id = me) then raise exception 'Board unavailable'; end if;
  if p_on then
    if not exists (select 1 from public.posts where id = p_post and status = 'published') then raise exception 'Post unavailable'; end if;
    if (select count(*) from public.wc65_board_posts where board_id = p_board and post_id <> p_post) >= 200 then raise exception 'A board holds up to 200 posts'; end if;
    insert into public.wc65_board_posts (board_id, post_id, owner_id) values (p_board, p_post, me) on conflict do nothing;
  else
    delete from public.wc65_board_posts where board_id = p_board and post_id = p_post and owner_id = me;
  end if;
end $fn$;

create or replace function public.wc65_delete_board(p_board uuid)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
begin
  perform public.wc61_assert_active();
  delete from public.wc65_boards where id = p_board and owner_id = auth.uid();
end $fn$;

create table public.wc65_profile_style (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  mood text check (mood is null or char_length(btrim(mood)) between 1 and 40),
  playing text check (playing is null or char_length(btrim(playing)) between 1 and 80),
  accent text check (accent is null or accent ~ '^#[0-9a-fA-F]{6}$'),
  layout text not null default 'grid' check (layout in ('grid','list')),
  updated_at timestamptz not null default now()
);
alter table public.wc65_profile_style enable row level security;
revoke all on public.wc65_profile_style from public, anon, authenticated;
grant select on public.wc65_profile_style to anon, authenticated;
grant select, insert, update, delete on public.wc65_profile_style to service_role;
create policy wc65_profile_style_read on public.wc65_profile_style for select to anon, authenticated using (true);

create or replace function public.wc65_set_profile_style(p_mood text, p_playing text, p_accent text, p_layout text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); mood text := nullif(btrim(coalesce(p_mood, '')), ''); pl text := nullif(btrim(coalesce(p_playing, '')), '');
begin
  perform public.wc61_assert_active();
  if me is null then raise exception 'Sign in first'; end if;
  if mood is not null and char_length(mood) > 40 then raise exception 'Mood can be up to 40 characters'; end if;
  if pl is not null and char_length(pl) > 80 then raise exception 'Now playing can be up to 80 characters'; end if;
  if p_accent is not null and p_accent !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Pick a valid colour'; end if;
  if coalesce(p_layout, 'grid') not in ('grid','list') then raise exception 'Layout must be grid or list'; end if;
  insert into public.wc65_profile_style (user_id, mood, playing, accent, layout) values (me, mood, pl, lower(p_accent), coalesce(p_layout, 'grid'))
  on conflict (user_id) do update set mood = excluded.mood, playing = excluded.playing, accent = excluded.accent, layout = excluded.layout, updated_at = now();
end $fn$;

revoke all on function public.wc65_create_board(text) from public, anon;
revoke all on function public.wc65_board_save(uuid, uuid, boolean) from public, anon;
revoke all on function public.wc65_delete_board(uuid) from public, anon;
revoke all on function public.wc65_set_profile_style(text, text, text, text) from public, anon;
grant execute on function public.wc65_create_board(text) to authenticated;
grant execute on function public.wc65_board_save(uuid, uuid, boolean) to authenticated;
grant execute on function public.wc65_delete_board(uuid) to authenticated;
grant execute on function public.wc65_set_profile_style(text, text, text, text) to authenticated;
