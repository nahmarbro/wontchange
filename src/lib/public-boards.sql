-- Boards and pins that everybody can look through, signed in or not.
-- The browser calls these. They only ever hand back ids of public posts; the pictures come through the same rules as the feed.
alter table public.wc65_boards add column if not exists is_public boolean not null default true;

-- A post anybody may see, that this viewer isn't blocked from.
create or replace function public.wc83_shown(p_post uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.posts p join public.profiles u on u.id = p.user_id and not u.suspended
    where p.id = p_post and p.status = 'published' and p.kind = 'post' and p.expires_at is null and not coalesce(public.wc67_blocked(auth.uid(), p.user_id), false));
$$;

-- Everybody's boards, or one person's. Your own come back too, private and empty ones included, when you ask for yourself.
create or replace function public.wc83_boards(p_owner uuid default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'public', x.is_public, 'owner', x.owner_id, 'username', x.username, 'avatar_url', x.avatar_url, 'count', x.n, 'covers', x.covers) order by x.latest desc), '[]'::jsonb)
  from (select b.id, b.name, b.is_public, b.owner_id, u.username, u.avatar_url, s.n, coalesce(s.covers, '[]'::jsonb) as covers, coalesce(s.latest, b.created_at) as latest
    from public.wc65_boards b join public.profiles u on u.id = b.owner_id and not u.suspended
    cross join lateral (select count(*) as n, max(k.created_at) as latest, jsonb_agg(k.post_id order by k.created_at desc) filter (where k.r <= 4) as covers
      from (select bp.post_id, bp.created_at, row_number() over (order by bp.created_at desc) as r from public.wc65_board_posts bp where bp.board_id = b.id and public.wc83_shown(bp.post_id)) k) s
    where (p_owner is null or b.owner_id = p_owner)
      and case when b.owner_id = auth.uid() then p_owner is not null or (b.is_public and s.n > 0)
        else b.is_public and s.n > 0 and not coalesce(public.wc67_blocked(auth.uid(), b.owner_id), false) end
    order by coalesce(s.latest, b.created_at) desc limit 60) x;
$$;

-- One board and its posts, newest first. Null when it isn't yours to see.
create or replace function public.wc83_board(p_board uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'public', b.is_public, 'owner', b.owner_id, 'username', u.username, 'avatar_url', u.avatar_url,
    'posts', coalesce((select jsonb_agg(k.post_id order by k.created_at desc) from (select bp.post_id, bp.created_at from public.wc65_board_posts bp where bp.board_id = b.id and public.wc83_shown(bp.post_id) order by bp.created_at desc limit 200) k), '[]'::jsonb))
  from public.wc65_boards b join public.profiles u on u.id = b.owner_id and not u.suspended
  where b.id = p_board and (b.owner_id = auth.uid() or (b.is_public and not coalesce(public.wc67_blocked(auth.uid(), b.owner_id), false)));
$$;

create or replace function public.wc83_board_public(p_board uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc65_boards set is_public = coalesce(p_on, true) where id = p_board and owner_id = auth.uid();
  if not found then raise exception 'Board unavailable'; end if;
end $$;

-- The latest pins from everybody, one line per post. Anyone who hid their pins in Settings stays out.
create or replace function public.wc83_pins() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('post', x.post, 'username', x.username, 'more', x.n - 1) order by x.latest desc), '[]'::jsonb)
  from (select k.post, (array_agg(k.username order by k.created_at desc))[1] as username, count(*) as n, max(k.created_at) as latest
    from (select p.id as post, u.username, i.created_at from public.profile_pins i
      join public.posts p on p.id::text = i.post_id
      join public.profiles u on u.id = i.user_id and not u.suspended
      where public.wc6_pin_visible(i.user_id) and public.wc83_shown(p.id) and not coalesce(public.wc67_blocked(auth.uid(), i.user_id), false)) k
    group by k.post order by max(k.created_at) desc limit 60) x;
$$;

revoke all on function public.wc83_shown(uuid), public.wc83_boards(uuid), public.wc83_board(uuid), public.wc83_board_public(uuid, boolean), public.wc83_pins() from public, anon, authenticated;
grant execute on function public.wc83_boards(uuid), public.wc83_board(uuid), public.wc83_pins() to anon, authenticated, service_role;
grant execute on function public.wc83_board_public(uuid, boolean) to authenticated;
