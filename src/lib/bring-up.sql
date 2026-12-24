-- Who's watching a live right now, so anybody in it can bring them up. Bringing up is still wc72_invite(), which keeps every rule:
-- blocks, 18+ for public lives, 20 an hour, and people the host took down. Nobody's camera turns on until they tap Go up.
create or replace function public.wc89_here(p_live uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.wc72_person(q.user_id) || jsonb_build_object('invited', q.invited) order by q.joined_at desc), '[]'::jsonb)
  from (select x.user_id, x.joined_at, exists (select 1 from public.wc72_invites i where i.live_id = l.id and i.user_id = x.user_id and i.stage and not x.benched) as invited
    from public.wc70_lives l join public.wc70_people x on x.live_id = l.id
    where l.id = p_live and l.ended_at is null
      -- When the host stops letting people ask, only the host's invites count.
      and (l.allow_ask or l.host_id = auth.uid())
      and public.wc70_can_watch(auth.uid(), l.id) and exists (select 1 from public.wc70_people me where me.live_id = l.id and me.user_id = auth.uid() and me.role <> 'removed')
      and x.user_id not in (auth.uid(), l.host_id) and x.role in ('watching', 'asking') and x.beat_at > now() - interval '30 seconds'
      and (not x.benched or l.host_id = auth.uid())
      and public.wc72_ok(auth.uid(), x.user_id) and not public.wc67_blocked(x.user_id, l.host_id) and public.wc70_can_talk(x.user_id, l.id)
    order by x.joined_at desc limit 50) q;
$$;
revoke all on function public.wc89_here(uuid) from public, anon, authenticated;
grant execute on function public.wc89_here(uuid) to authenticated, service_role;
