-- Close friends: stories only visible to people you pick. Applied to production as wc66_close_friends.
-- A friends-only story is stored with status 'friends' (never 'published'), so every public read path
-- (RLS "Published posts are public", feeds, push) leaves it out unless it is explicitly allowed below.
alter table public.posts add column if not exists audience text not null default 'public' check (audience in ('public', 'friends'));
alter table public.posts drop constraint if exists posts_status_check;
alter table public.posts add constraint posts_status_check check (status in ('published', 'pending', 'removed', 'friends'));

create or replace function public.wc66_posts_audience_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.audience = 'friends' then
    if new.kind <> 'story' then raise exception 'Only stories can be shared with close friends'; end if;
    -- Whenever a friends-only story would become public (including a moderator approving it), keep it friends-only.
    if new.status = 'published' then new.status := 'friends'; end if;
  elsif new.status = 'friends' then
    raise exception 'A friends-only status needs the friends audience';
  end if;
  return new;
end $$;
drop trigger if exists wc66_posts_audience_guard on public.posts;
create trigger wc66_posts_audience_guard before insert or update on public.posts for each row execute function public.wc66_posts_audience_guard();

create table if not exists public.wc66_close_friends (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);
alter table public.wc66_close_friends enable row level security;
revoke all on public.wc66_close_friends from public, anon, authenticated;
grant select on public.wc66_close_friends to authenticated;
grant all on public.wc66_close_friends to service_role;
drop policy if exists "Owners see their close friends" on public.wc66_close_friends;
create policy "Owners see their close friends" on public.wc66_close_friends for select to authenticated using (owner_id = auth.uid());

create or replace function public.wc66_is_close_friend(p_owner uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc66_close_friends where owner_id = p_owner and friend_id = auth.uid());
$$;
revoke all on function public.wc66_is_close_friend(uuid) from public, anon;
grant execute on function public.wc66_is_close_friend(uuid) to authenticated;

drop policy if exists "Close friends see friends-only stories" on public.posts;
create policy "Close friends see friends-only stories" on public.posts for select to authenticated
  using (status = 'friends' and kind = 'story' and public.wc66_is_close_friend(user_id));

create or replace function public.wc66_set_close_friend(p_friend uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if p_friend is null or p_friend = me then raise exception 'Choose someone else'; end if;
  if not exists (select 1 from public.profiles where id = p_friend and not suspended) then raise exception 'Member unavailable'; end if;
  if p_on then
    if public.wc3_are_blocked(me, p_friend) then raise exception 'Member unavailable'; end if;
    if (select count(*) from public.wc66_close_friends where owner_id = me) >= 200 then raise exception 'Your close friends list is full (200).'; end if;
    insert into public.wc66_close_friends (owner_id, friend_id) values (me, p_friend) on conflict do nothing;
  else
    delete from public.wc66_close_friends where owner_id = me and friend_id = p_friend;
  end if;
end $$;
revoke all on function public.wc66_set_close_friend(uuid, boolean) from public, anon;
grant execute on function public.wc66_set_close_friend(uuid, boolean) to authenticated;
