-- Add people to an EXISTING group (applied to production 2026-12-07 as migration wc65_invite_to_group).
-- Same rules as wc61_create_group: mutual followers only, not blocked/suspended, they must still accept the invite.
-- Only the group creator and moderators may call it. Tested on scratch Postgres (14 scenarios).

create or replace function public.wc65_invite_to_group(p_chat uuid, p_users uuid[])
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); people uuid[]; other_id uuid; inv uuid; added integer := 0; room_size integer;
begin
  perform public.wc61_assert_active();
  perform 1 from public.wc3_chats where id = p_chat and kind = 'group' for update;
  if not found or not public.wc61_member_exists(p_chat, me) then raise exception 'Group unavailable'; end if;
  if not (
    exists (select 1 from public.wc3_chats where id = p_chat and creator_id = me)
    or exists (select 1 from public.wc_group_roles where chat_id = p_chat and user_id = me and role = 'moderator')
  ) then raise exception 'Only the group creator and moderators can add people'; end if;
  select array_agg(distinct x) into people from unnest(p_users) x where x is not null and x <> me;
  if coalesce(cardinality(people), 0) not between 1 and 19 then raise exception 'Select 1 to 19 mutual friends'; end if;
  select (select count(*) from public.wc3_members where chat_id = p_chat)
       + (select count(*) from public.wc61_group_invites where chat_id = p_chat and status = 'pending')
    into room_size;
  foreach other_id in array people loop
    if public.wc61_member_exists(p_chat, other_id) then continue; end if;
    if not exists (select 1 from public.profiles where id = other_id and not suspended)
       or exists (select 1 from auth.users where id = other_id and banned_until > now())
       or public.wc3_are_blocked(me, other_id) or not public.wc3_accepts_dm(other_id, me) or not public.wc3_mutual(me, other_id)
    then raise exception 'A friend is unavailable or not a mutual follower'; end if;
    if exists (select 1 from public.wc61_group_invites where chat_id = p_chat and invitee_id = other_id and status = 'pending') then continue; end if;
    if room_size >= 20 then raise exception 'Group is full'; end if;
    insert into public.wc61_group_invites (chat_id, inviter_id, invitee_id) values (p_chat, me, other_id)
      on conflict (chat_id, invitee_id) do update set inviter_id = excluded.inviter_id, status = 'pending', created_at = now()
      returning id into inv;
    insert into public.wc61_notifications (recipient_id, actor_id, kind, chat_id, source_key)
      values (other_id, me, 'group_invite', p_chat, 'invite:' || inv)
      on conflict (source_key) do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;
    room_size := room_size + 1;
    added := added + 1;
  end loop;
  return added;
end
$fn$;
revoke all on function public.wc65_invite_to_group(uuid, uuid[]) from public, anon;
grant execute on function public.wc65_invite_to_group(uuid, uuid[]) to authenticated;
