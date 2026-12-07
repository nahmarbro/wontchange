-- Minimal production-shaped dependencies for an isolated Auth/Storage smoke test.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  suspended boolean not null default false
);
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  kind text not null,
  caption text not null default '',
  media_path text,
  media_type text,
  music_path text,
  music_title text not null default '',
  hashtags text[] not null default '{}',
  status text not null,
  moderation_note text not null default '',
  expires_at timestamptz
);
create table public.wc62_post_media (
  post_id uuid not null references public.posts(id) on delete cascade,
  storage_path text not null,
  position integer not null,
  primary key (post_id, position)
);
create table public.profile_pins (user_id uuid not null, post_id uuid not null);
create table public.fixture_private_pin_boards(user_id uuid primary key);
create table public.fixture_blocks(blocker_id uuid not null, blocked_id uuid not null);

alter table public.profile_pins enable row level security;
grant select on public.profile_pins to authenticated, anon;
grant select on public.profiles, public.posts to authenticated;
grant insert, select on public.posts, public.wc62_post_media to service_role;
create policy fixture_legacy_pin_read on public.profile_pins for select using (true);
create function public.wc6_pin_visible(p_user uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select p_user = auth.uid() or not exists (
    select 1 from public.fixture_private_pin_boards where user_id = p_user
  )
$$;
create function public.wc3_are_blocked(p_a uuid, p_b uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (
    select 1 from public.fixture_blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  )
$$;
