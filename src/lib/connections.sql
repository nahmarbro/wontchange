-- Links to people's Spotify, SoundCloud and Instagram. They type these in themselves: nothing here proves the account is theirs.
-- Uses wc72_friends() and wc72_ok() from together.sql.
create table if not exists public.wc74_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  service text not null check (service in ('spotify', 'soundcloud', 'instagram')),
  handle text not null check (handle ~ '^[A-Za-z0-9_.%/-]{1,80}$'),
  audience text not null default 'friends' check (audience in ('friends', 'everyone')),
  created_at timestamptz not null default now(),
  unique (user_id, service)
);

-- "Everyone" means everyone signed in. Blocked people and paused profiles are left out.
create or replace function public.wc74_connections(p_user uuid, p_owner uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('service', c.service, 'handle', c.handle, 'audience', c.audience) order by array_position(array['spotify', 'soundcloud', 'instagram'], c.service)), '[]'::jsonb)
  from public.wc74_connections c
  where c.user_id = p_owner and (p_user = p_owner or (public.wc72_ok(p_user, p_owner) and (c.audience = 'everyone' or public.wc72_friends(p_user, p_owner))));
$$;

create or replace function public.wc74_connect(p_user uuid, p_service text, p_handle text, p_audience text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if p_handle is null then delete from public.wc74_connections where user_id = p_user and service = p_service; return; end if;
  insert into public.wc74_connections (user_id, service, handle, audience) values (p_user, p_service, p_handle, p_audience)
    on conflict (user_id, service) do update set handle = excluded.handle, audience = excluded.audience;
end $$;

-- Only the app's server can touch these.
alter table public.wc74_connections enable row level security;
revoke all on public.wc74_connections from public, anon, authenticated;
grant all on public.wc74_connections to service_role;
revoke all on function public.wc74_connections(uuid, uuid), public.wc74_connect(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.wc74_connections(uuid, uuid), public.wc74_connect(uuid, text, text, text) to service_role;
