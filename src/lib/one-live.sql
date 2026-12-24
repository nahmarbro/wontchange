-- One live, one place: when somebody has the same live open twice, the copy they opened last keeps it.
-- Without this the copy without a camera took them off the panel, and both kept replacing each other's connection.
-- Run after co-owner.sql.
alter table public.wc70_people add column if not exists copy uuid;

create or replace function public.wc84_here(p_live uuid, p_copy uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc70_people set copy = p_copy where live_id = p_live and user_id = auth.uid() and role <> 'removed';
end $$;
revoke all on function public.wc84_here(uuid, uuid) from public, anon, authenticated;
grant execute on function public.wc84_here(uuid, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.wc71_extras(p_user uuid, p_live uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    -- Which of your open copies has the live. Only ever your own.
    'copy', (select x.copy from public.wc70_people x where x.live_id = l.id and x.user_id = p_user),
    'slow', l.slow_seconds, 'sounds', l.allow_sounds, 'movie', l.movie_night,
    'glow', (select jsonb_object_agg(g.user_id, g.color) from public.wc70_people x join public.wc71_glow g on g.user_id = x.user_id where x.live_id = l.id and x.role = 'stage'),
    -- Who invited you up, while you can still go.
    'up', case when public.wc72_may_step_up(p_user, l.id) and not exists (select 1 from public.wc70_people x where x.live_id = l.id and x.user_id = p_user and x.role = 'stage')
      then coalesce((select b.username from public.wc72_invites i join public.profiles b on b.id = i.by_id where i.live_id = l.id and i.user_id = p_user and i.status = 'yes'), (select h.username from public.profiles h where h.id = l.host_id)) end,
    'back', (select x.was_up from public.wc70_people x where x.live_id = l.id and x.user_id = p_user),
    -- The owner is in here. Shown to everybody.
    'boss', (select b.username from public.wc70_people x join public.profiles b on b.id = x.user_id where x.live_id = l.id and x.user_id <> l.host_id and x.role <> 'removed' and x.beat_at > now() - interval '15 seconds' and public.wc70_is_owner(x.user_id) limit 1),
    -- Everybody who runs the app and is in here, so two of them can be announced at once.
    'bosses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'username', b.username) order by b.username) from public.wc70_people x join public.profiles b on b.id = x.user_id where x.live_id = l.id and x.user_id <> l.host_id and x.role <> 'removed' and x.beat_at > now() - interval '15 seconds' and public.wc70_is_owner(x.user_id)), '[]'::jsonb),
    'invites', case when l.host_id = p_user or public.wc70_is_owner(p_user) then coalesce((select jsonb_agg(jsonb_build_object('user_id', i.user_id, 'username', u.username, 'avatar_url', u.avatar_url, 'by', b.username) order by i.created_at)
      from public.wc72_invites i join public.profiles u on u.id = i.user_id and not u.suspended join public.profiles b on b.id = i.by_id where i.live_id = l.id and i.status = 'wait' and not public.wc67_blocked(p_user, i.user_id)), '[]'::jsonb) end,
    'pinned', (select jsonb_build_object('id', c.id, 'username', u.username, 'body', c.body) from public.wc70_chat c join public.profiles u on u.id = c.user_id and not u.suspended
      where c.id = l.pinned_chat and not public.wc67_blocked(p_user, c.user_id)),
    'vote', (select jsonb_build_object('id', v.id, 'kind', v.kind, 'question', v.question, 'options', v.options, 'by', v.started_by, 'username', u.username,
        'open', v.ends_at > now(), 'seconds', greatest(0, ceil(extract(epoch from v.ends_at - now())))::int,
        'mine', (select b.choice from public.wc71_ballots b where b.vote_id = v.id and b.user_id = p_user),
        'counts', (select jsonb_agg((select count(*) from public.wc71_ballots b where b.vote_id = v.id and b.choice = i) order by i) from generate_series(0, jsonb_array_length(v.options) - 1) i))
      from public.wc71_votes v join public.profiles u on u.id = v.started_by
      where v.live_id = l.id and v.ends_at > now() - interval '12 seconds' order by v.created_at desc limit 1))
  from public.wc70_lives l where l.id = p_live;
$function$;
