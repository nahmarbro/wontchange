-- Only the copy of the app you're really using can speak for you in a live.
-- An old tab or window left open used to take you off the panel, un-mute you, and empty your spot, because the database couldn't tell your copies apart.
-- Run after co-owner.sql and one-live.sql.
begin;
alter table public.wc70_people add column if not exists copy_strict boolean not null default false; -- the copy in charge says its name on every check-in

-- The check-in itself moves to wc86_beat, and wc70_beat becomes the door in front of it.
do $$ begin
  if to_regprocedure('public.wc86_beat(uuid,integer,boolean,boolean,boolean)') is null then
    alter function public.wc70_beat(uuid, integer, boolean, boolean, boolean) rename to wc86_beat;
  end if;
end $$;
revoke all on function public.wc86_beat(uuid, integer, boolean, boolean, boolean) from public, anon, authenticated;

-- A phone that left the app keeps its spot for 10 minutes instead of 2. Nobody sees it on the panel meanwhile.
do $$ declare def text := pg_get_functiondef('public.wc86_beat(uuid,integer,boolean,boolean,boolean)'::regprocedure);
  was text := '(role = ''stage'' and beat_at < now() - interval ''2 minutes'')';
begin
  if position(was in def) > 0 then execute replace(def, was, replace(was, '2 minutes', '10 minutes'));
  elsif position(replace(was, '2 minutes', '10 minutes') in def) = 0 then raise exception 'wc86_beat is not the version this file expects'; end if;
end $$;

create or replace function public.wc70_beat(p_live uuid, p_hearts int default 0, p_quiet boolean default false, p_cam_off boolean default null, p_screen boolean default false, p_copy uuid default null, p_claim boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.wc70_people; result jsonb; taking boolean := coalesce(p_claim, false) and p_copy is not null;
begin
  select * into p from public.wc70_people where live_id = p_live and user_id = auth.uid();
  if found and p.copy_strict and p.copy is distinct from p_copy and not taking then
    return jsonb_build_object('over', 'You opened this live somewhere else.', 'moved', true);
  end if;
  result := public.wc86_beat(p_live, p_hearts, p_quiet, p_cam_off, p_screen);
  if taking and not (result ? 'over') then
    update public.wc70_people set copy = p_copy, copy_strict = true where live_id = p_live and user_id = auth.uid() and role <> 'removed';
    result := jsonb_set(result, '{extras,copy}', to_jsonb(p_copy));
  end if;
  return result;
end $$;
revoke all on function public.wc70_beat(uuid, int, boolean, boolean, boolean, uuid, boolean) from public, anon, authenticated;
grant execute on function public.wc70_beat(uuid, int, boolean, boolean, boolean, uuid, boolean) to authenticated;

-- Closing a copy that isn't in charge changes nothing.
drop function if exists public.wc70_leave(uuid, boolean);
create or replace function public.wc70_leave(p_live uuid, p_gone boolean default true, p_copy uuid default null) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc70_people x set beat_at = least(x.beat_at, now() - interval '31 seconds'),
      was_up = x.was_up or (p_gone and x.role = 'stage' and l.host_id <> x.user_id),
      role = case when p_gone and x.role in ('stage', 'asking') and l.host_id <> x.user_id then 'watching' else x.role end,
      sent = case when p_gone then '[]'::jsonb else x.sent end
    from public.wc70_lives l where l.id = x.live_id and x.live_id = p_live and x.user_id = auth.uid() and x.role <> 'removed'
      and not (x.copy_strict and x.copy is distinct from p_copy);
$$;
revoke all on function public.wc70_leave(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.wc70_leave(uuid, boolean, uuid) to authenticated;

-- The app from before this file. It can't say its name on every check-in, so the check-in can't ask for it.
create or replace function public.wc84_here(p_live uuid, p_copy uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc70_people set copy = p_copy, copy_strict = false where live_id = p_live and user_id = auth.uid() and role <> 'removed';
end $$;
commit;
