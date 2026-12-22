-- Fixes blocks being ignored by Change my mind and Eras (live from 2026-12-22). Changes functions only, no data.
-- True if either person blocked the other. The app's own wc3_are_blocked() only answers for the signed-in person making the
-- request, so it always says "no" to the service role; everything the server calls has to use this one.
create or replace function public.wc67_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc3_blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a));
$$;
revoke all on function public.wc67_blocked(uuid, uuid) from public, anon, authenticated;
grant execute on function public.wc67_blocked(uuid, uuid) to service_role;

do $$ declare f record; begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname in ('wc67_argue', 'wc67_list', 'wc68_list_eras') loop
    execute replace(pg_get_functiondef(f.oid), 'public.wc3_are_blocked(', 'public.wc67_blocked(');
  end loop;
end $$;
