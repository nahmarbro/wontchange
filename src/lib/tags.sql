-- Custom tags the owner gives to verified members, and what each tag lets them do. Runs after owner.sql, co-owner.sql and backstage.sql.
-- Only the owner (not co-owners) can give, change or take one. Losing the check mark hides the tag, and getting it back shows it again.
create table if not exists public.wc93_tags (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  tag text not null check (char_length(tag) between 1 and 12),
  colors text[] not null check (array_length(colors, 1) = 3),   -- the tag itself is the middle one
  name boolean not null default false,          -- moving colors on their name
  profile boolean not null default false,       -- entrance on their profile
  entrance boolean not null default false,      -- entrance when they go up in a live
  glow boolean not null default false,          -- moving glow when they talk in a live
  own_colors boolean not null default false,    -- they can pick their own colors
  own_words boolean not null default false,     -- they can change what it says
  updated_at timestamptz not null default now()
);
alter table public.wc93_tags enable row level security;
revoke all on public.wc93_tags from public, anon, authenticated;
grant all on public.wc93_tags to service_role;

-- What everybody's app needs to draw them. The people who run the app have their own look, so they're never in here.
create or replace function public.wc93_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'username', u.username, 'tag', t.tag, 'colors', t.colors, 'name', t.name, 'profile', t.profile, 'entrance', t.entrance, 'glow', t.glow, 'own_colors', t.own_colors, 'own_words', t.own_words) order by u.username), '[]'::jsonb)
  from public.wc93_tags t join public.profiles u on u.id = t.user_id and u.verified and not u.suspended
  where not public.wc70_is_owner(t.user_id);
$$;

-- Everybody the owner can give one to. Null for anybody else.
create or replace function public.wc93_people() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.wc82_is_top(auth.uid()) then coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'username', u.username, 'display_name', u.display_name, 'avatar_url', u.avatar_url) order by u.username)
    from public.profiles u where u.verified and not u.suspended and not public.wc70_is_owner(u.id)), '[]'::jsonb) end;
$$;

create or replace function public.wc93_give(p_user uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare words text := btrim(coalesce(p->>'tag', '')); before text;
begin
  perform public.wc61_assert_active();
  if not coalesce(public.wc82_is_top(auth.uid()), false) then raise exception 'Only the owner can give tags'; end if;
  if public.wc70_is_owner(p_user) then raise exception 'They set their own tag in Owner settings'; end if;
  if not exists (select 1 from public.profiles where id = p_user and verified and not suspended) then raise exception 'Tags are for verified members'; end if;
  if words = '' then raise exception 'Type what the tag says'; end if;
  if char_length(words) > 12 then raise exception 'Keep the tag to 12 letters'; end if;
  select tag into before from public.wc93_tags where user_id = p_user;
  insert into public.wc93_tags (user_id, tag, colors, name, profile, entrance, glow, own_colors, own_words)
    values (p_user, words, public.wc81_colors(coalesce(p->'colors', '[]'::jsonb), 3, 3), coalesce((p->>'name')::boolean, false), coalesce((p->>'profile')::boolean, false), coalesce((p->>'entrance')::boolean, false),
      coalesce((p->>'glow')::boolean, false), coalesce((p->>'own_colors')::boolean, false), coalesce((p->>'own_words')::boolean, false))
    on conflict (user_id) do update set tag = excluded.tag, colors = excluded.colors, name = excluded.name, profile = excluded.profile, entrance = excluded.entrance, glow = excluded.glow, own_colors = excluded.own_colors, own_words = excluded.own_words, updated_at = now();
  if before is distinct from words then perform public.wc92_add(auth.uid(), 'tag_give', p_user, words); end if;
end $$;

create or replace function public.wc93_take(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare before text;
begin
  perform public.wc61_assert_active();
  if not coalesce(public.wc82_is_top(auth.uid()), false) then raise exception 'Only the owner can take tags away'; end if;
  delete from public.wc93_tags where user_id = p_user returning tag into before;
  if before is not null then perform public.wc92_add(auth.uid(), 'tag_take', p_user, before); end if;
end $$;

-- The member's own changes. Each one only works while the owner allows it.
create or replace function public.wc93_my_colors(p_colors jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc93_tags t set colors = public.wc81_colors(p_colors, 3, 3), updated_at = now()
    where t.user_id = auth.uid() and t.own_colors and exists (select 1 from public.profiles u where u.id = t.user_id and u.verified);
  if not found then raise exception 'You can''t change your tag''s colors'; end if;
end $$;
-- Words only come from the app's server (tags.functions.ts), after the safety check.
create or replace function public.wc93_my_words(p_user uuid, p_tag text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.wc93_tags t set tag = btrim(p_tag), updated_at = now()
    where t.user_id = p_user and t.own_words and exists (select 1 from public.profiles u where u.id = t.user_id and u.verified and not u.suspended);
  if not found then raise exception 'You can''t change what your tag says'; end if;
end $$;

revoke all on function public.wc93_list(), public.wc93_people(), public.wc93_give(uuid, jsonb), public.wc93_take(uuid), public.wc93_my_colors(jsonb), public.wc93_my_words(uuid, text) from public, anon, authenticated;
grant execute on function public.wc93_list() to anon, authenticated, service_role;
grant execute on function public.wc93_people(), public.wc93_give(uuid, jsonb), public.wc93_take(uuid), public.wc93_my_colors(jsonb) to authenticated, service_role;
grant execute on function public.wc93_my_words(uuid, text) to service_role;
