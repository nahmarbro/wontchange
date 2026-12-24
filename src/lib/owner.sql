-- The owner's own settings. One row. Only the owner (wc3_roles.role = 'owner') can change it.
create table if not exists public.wc81_owner (
  one boolean primary key default true check (one),
  auto_pin boolean not null default true,      -- every live they start goes to the top
  entrance boolean not null default true,      -- an effect when they come into a live
  glow boolean not null default true,          -- moving colors when they talk
  name boolean not null default true,          -- moving colors on their name
  tag text check (char_length(tag) between 1 and 12),
  profile boolean not null default true,       -- an effect when somebody opens their profile
  colors text[] not null default array['#ff4f9a', '#ffd34f', '#4fc3ff'],
  dots text[] not null default array['#ffc2d9', '#ffd9b8', '#fff1b3', '#c9f2c7', '#b8ecec', '#bfd9ff', '#d6c8ff', '#f7c6f4'],
  post uuid references public.posts(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists wc81_owner_post on public.wc81_owner (post);
insert into public.wc81_owner (tag) select 'OWNER' where not exists (select 1 from public.wc81_owner);
alter table public.wc81_owner enable row level security;
revoke all on public.wc81_owner from public, anon, authenticated;
grant all on public.wc81_owner to service_role;

create or replace function public.wc81_colors(p jsonb, p_min int, p_max int) returns text[]
language plpgsql immutable set search_path = public, pg_temp as $$
declare out text[];
begin
  if jsonb_typeof(p) <> 'array' then raise exception 'Pick your colors again'; end if;
  select array_agg(lower(c) order by n) into out from jsonb_array_elements_text(p) with ordinality x(c, n);
  if coalesce(array_length(out, 1), 0) not between p_min and p_max or exists (select 1 from unnest(out) c where c !~ '^#[0-9a-f]{6}$') then raise exception 'Pick your colors again'; end if;
  return out;
end $$;

-- What everybody's app needs to draw. Nothing private.
create or replace function public.wc81_look() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', r.user_id, 'username', u.username, 'auto_pin', o.auto_pin, 'entrance', o.entrance, 'glow', o.glow, 'name', o.name, 'tag', o.tag, 'profile', o.profile, 'colors', o.colors, 'dots', o.dots,
    'post', (select p.id from public.posts p where p.id = o.post and p.status = 'published' and p.kind = 'post' and p.user_id = r.user_id))
  from public.wc81_owner o join public.wc3_roles r on r.role = 'owner' join public.profiles u on u.id = r.user_id and not u.suspended limit 1;
$$;

-- Changes only what it's given.
create or replace function public.wc81_set(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not public.wc70_is_owner(auth.uid()) then raise exception 'Only the owner can do that'; end if;
  if p ? 'tag' and char_length(btrim(p->>'tag')) > 12 then raise exception 'Keep your tag to 12 letters'; end if;
  if p->>'post' is not null and not exists (select 1 from public.posts where id = (p->>'post')::uuid and user_id = auth.uid() and kind = 'post' and status = 'published' and expires_at is null) then raise exception 'You can only pin your own post'; end if;
  update public.wc81_owner set
    auto_pin = coalesce((p->>'auto_pin')::boolean, auto_pin), entrance = coalesce((p->>'entrance')::boolean, entrance), glow = coalesce((p->>'glow')::boolean, glow),
    name = coalesce((p->>'name')::boolean, name), profile = coalesce((p->>'profile')::boolean, profile),
    tag = case when p ? 'tag' then nullif(btrim(p->>'tag'), '') else tag end,
    post = case when p ? 'post' then (p->>'post')::uuid else post end,
    colors = case when p ? 'colors' then public.wc81_colors(p->'colors', 3, 3) else colors end,
    dots = case when p ? 'dots' then public.wc81_colors(p->'dots', 1, 12) else dots end,
    updated_at = now()
  where one = true; -- Supabase refuses any update without a where
end $$;

-- Counts only. p_today is midnight where the owner is.
create or replace function public.wc81_stats(p_today timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare day timestamptz := greatest(least(p_today, now()), now() - interval '2 days');
begin
  if not public.wc70_is_owner(auth.uid()) then raise exception 'Only the owner can do that'; end if;
  return jsonb_build_object(
    'members', (select count(*) from public.profiles), 'joined_today', (select count(*) from public.profiles where created_at >= day), 'joined_week', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'posts', (select count(*) from public.posts where kind = 'post' and status = 'published'), 'posts_today', (select count(*) from public.posts where kind = 'post' and created_at >= day), 'stories_today', (select count(*) from public.posts where kind = 'story' and created_at >= day),
    'comments_today', (select count(*) from public.post_comments where created_at >= day),
    'lives_now', (select count(*) from public.wc70_lives where ended_at is null and beat_at > now() - interval '2 minutes'), 'lives_today', (select count(*) from public.wc70_lives where started_at >= day),
    'in_lives', (select count(*) from public.wc70_people where beat_at > now() - interval '30 seconds'));
end $$;

revoke all on function public.wc81_colors(jsonb, int, int), public.wc81_look(), public.wc81_set(jsonb), public.wc81_stats(timestamptz) from public, anon, authenticated;
grant execute on function public.wc81_look() to anon, authenticated, service_role;
grant execute on function public.wc81_set(jsonb), public.wc81_stats(timestamptz) to authenticated;
