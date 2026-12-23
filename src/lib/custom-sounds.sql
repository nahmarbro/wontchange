-- Verified members' own soundboard sounds. Up to 8 each, 5 seconds at most.
-- A sound the automatic check couldn't hear waits (status 'wait') until a moderator has listened to it.
create table if not exists public.wc75_sounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 20),
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.wav$'),
  status text not null check (status in ('ok', 'wait')),
  created_at timestamptz not null default now()
);
create index if not exists wc75_sounds_user on public.wc75_sounds (user_id);

-- Private, and with no upload rule: only the app's server puts files here, after checking them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soundboard', 'soundboard', false, 400000, array['audio/wav']) on conflict (id) do nothing;

create or replace function public.wc75_can_add(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if not exists (select 1 from public.profiles where id = p_user and verified) then raise exception 'Your own sounds are for verified members'; end if;
  if (select count(*) from public.wc75_sounds where user_id = p_user) >= 8 then raise exception 'You have 8 sounds. Delete one to add another'; end if;
end $$;
create or replace function public.wc75_sound_add(p_user uuid, p_name text, p_path text, p_ok boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('wc75-' || p_user::text, 0));
  perform public.wc75_can_add(p_user);
  insert into public.wc75_sounds (user_id, name, path, status) values (p_user, btrim(p_name), p_path, case when p_ok then 'ok' else 'wait' end);
end $$;

-- Losing the badge hides your sounds. Getting it back brings them back.
create or replace function public.wc75_sound_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('verified', coalesce(p.verified and not p.suspended, false),
    'sounds', case when p.verified and not p.suspended then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'waiting', s.status = 'wait', 'path', s.path) order by s.created_at) from public.wc75_sounds s where s.user_id = p.id), '[]'::jsonb) else '[]'::jsonb end)
  from public.profiles p where p.id = p_user;
$$;
create or replace function public.wc75_sound_waiting(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.is_staff(p_user) then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'path', s.path, 'username', p.username, 'mine', s.user_id = p_user) order by s.created_at)
    from (select * from public.wc75_sounds where status = 'wait' order by created_at limit 50) s join public.profiles p on p.id = s.user_id), '[]'::jsonb) end;
$$;

-- Take one down: your own, or any if you're staff. Returns the file to delete.
create or replace function public.wc75_sound_remove(p_user uuid, p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare gone text;
begin
  delete from public.wc75_sounds where id = p_id and (user_id = p_user or public.is_staff(p_user)) returning path into gone;
  if gone is null then raise exception 'You can''t remove that'; end if;
  return gone;
end $$;
create or replace function public.wc75_sound_approve(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc67_assert_user(p_user);
  if not public.is_staff(p_user) then raise exception 'Only staff can do that'; end if;
  if exists (select 1 from public.wc75_sounds where id = p_id and user_id = p_user) and not public.has_role(p_user, 'admin') then raise exception 'Someone else on staff has to approve yours'; end if;
  update public.wc75_sounds set status = 'ok' where id = p_id and status = 'wait';
end $$;

do $$ declare f record; begin
  alter table public.wc75_sounds enable row level security;
  revoke all on public.wc75_sounds from public, anon, authenticated;
  grant all on public.wc75_sounds to service_role;
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc75\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
