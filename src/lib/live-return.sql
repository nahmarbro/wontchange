-- Coming back to a live without making it start over for everybody else (wc106).
-- Run after live.sql, live-checks.sql and live-steady.sql. Replaces wc70_beat, wc70_set_session and wc70_sent, so change those here from now on.
-- Works with the app from before it, too.

-- The last time an iPhone said its screen is still going out. It says so every four seconds or so (phone-share.server.ts).
alter table public.wc70_people add column if not exists share_at timestamptz;

-- The part of `sent` that comes from a phone's screen. It has a connection of its own, so it outlives the page.
create or replace function public.wc106_share(p_sent jsonb, p_at timestamptz) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(t), '[]'::jsonb) from jsonb_array_elements(p_sent) t
    where p_at > now() - interval '12 seconds' and t ? 'session' and (t->>'kind' = 'screen' or (t->>'kind' = 'video' and t ? 'was'));
$$;

-- A new connection forgets what the old one sent, except a screen that's still going.
create or replace function public.wc70_set_session(p_user uuid, p_live uuid, p_session text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.wc70_can_watch(p_user, p_live) then raise exception 'You can''t watch this live'; end if;
  update public.wc70_people set session_id = p_session, sent = public.wc106_share(sent, share_at), got = '[]'::jsonb where live_id = p_live and user_id = p_user and role <> 'removed';
  if not found then raise exception 'You can''t watch this live'; end if;
end $$;

-- Their camera connected again while their phone's screen is still going: the screen stays up, and the camera waits behind it.
create or replace function public.wc70_sent(p_user uuid, p_live uuid, p_session text, p_tracks jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare share jsonb; screen jsonb; tracks jsonb := p_tracks;
begin
  select public.wc106_share(sent, share_at) into share from public.wc70_people where live_id = p_live and user_id = p_user for update;
  select t into screen from jsonb_array_elements(share) t where t->>'kind' = 'video' limit 1;
  if screen is not null and exists (select 1 from jsonb_array_elements(p_tracks) t where t->>'kind' = 'video') and not exists (select 1 from jsonb_array_elements(p_tracks) t where t->>'kind' = 'video' and t ? 'session') then
    select jsonb_agg(case when t->>'kind' = 'video' then screen || jsonb_build_object('mid', t->>'mid', 'was', jsonb_build_object('mid', t->>'mid', 'name', t->>'name')) else t end) into tracks
      from jsonb_array_elements(p_tracks) t where t->>'kind' <> 'screen';
    tracks := tracks || coalesce((select jsonb_agg(t) from jsonb_array_elements(share) t where t->>'kind' = 'screen'), '[]'::jsonb);
  end if;
  update public.wc70_people set sent = tracks where live_id = p_live and user_id = p_user and role = 'stage' and session_id = p_session and public.wc70_can_talk(p_user, p_live);
  return found;
end $$;

-- The check-in, with `parts`: which picture, voice and screen sound each person sends now, so phones only fetch what changed.
create or replace function public.wc70_beat(p_live uuid, p_hearts integer default 0, p_quiet boolean default false, p_cam_off boolean default null, p_screen boolean default false, p_copy uuid default null, p_claim boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.wc70_people; result jsonb; taking boolean := coalesce(p_claim, false) and p_copy is not null;
begin
  select * into p from public.wc70_people where live_id = p_live and user_id = auth.uid();
  if found and p.copy_strict and p.copy is distinct from p_copy and not taking then
    return jsonb_build_object('over', 'You opened this live somewhere else.', 'moved', true);
  end if;
  -- A page that just came back doesn't know yet that the phone's screen is still going.
  result := public.wc86_beat(p_live, p_hearts, p_quiet, p_cam_off, coalesce(p_screen, false) or coalesce(p.share_at > now() - interval '12 seconds', false));
  if taking and not (result ? 'over') then
    update public.wc70_people set copy = p_copy, copy_strict = true where live_id = p_live and user_id = auth.uid() and role <> 'removed';
    result := jsonb_set(result, '{extras,copy}', to_jsonb(p_copy));
  end if;
  if jsonb_typeof(result->'stage') = 'array' then
    result := jsonb_set(result, '{stage}', coalesce((select jsonb_agg(s || jsonb_build_object('parts', (select coalesce(jsonb_object_agg(t->>'kind', right(t->>'name', 12)), '{}'::jsonb) from public.wc70_people x, jsonb_array_elements(x.sent) t where x.id = (s->>'id')::uuid)) order by n)
      from jsonb_array_elements(result->'stage') with ordinality as a(s, n)), '[]'::jsonb));
  end if;
  return result;
end $$;

revoke all on function public.wc106_share(jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.wc70_set_session(uuid, uuid, text), public.wc70_sent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.wc70_set_session(uuid, uuid, text), public.wc70_sent(uuid, uuid, text, jsonb) to service_role;
revoke all on function public.wc70_beat(uuid, integer, boolean, boolean, boolean, uuid, boolean) from public, anon;
grant execute on function public.wc70_beat(uuid, integer, boolean, boolean, boolean, uuid, boolean) to authenticated;
