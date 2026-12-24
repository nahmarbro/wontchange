-- The owner can kick or ban anybody from a group chat they're in, or take anybody out of a live, even the person who made it.
-- Runs after co-owner.sql, one-live.sql and live-steady.sql. Replaces wc70_take_off from co-owner.sql.

-- Group chats: the one owner only, and only in groups they belong to. Private groups they aren't in stay private.
create table if not exists public.wc88_group_bans (
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index if not exists wc88_group_bans_user on public.wc88_group_bans (user_id);
alter table public.wc88_group_bans enable row level security;
revoke all on public.wc88_group_bans from public, anon, authenticated;
grant all on public.wc88_group_bans to service_role;

create or replace function public.wc88_runs_group(p_chat uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.wc82_is_top(auth.uid()), false)
    and exists (select 1 from public.wc3_chats c join public.wc3_members m on m.chat_id = c.id and m.user_id = auth.uid() where c.id = p_chat and c.kind = 'group');
$$;

-- Nothing for everybody else, so the app knows not to show the controls.
create or replace function public.wc88_group_people(p_chat uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.wc88_runs_group(p_chat) then jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'username', u.username, 'creator', u.id = c.creator_id) order by u.username), '[]'::jsonb)
      from public.wc3_members m join public.wc3_chats c on c.id = m.chat_id join public.profiles u on u.id = m.user_id where m.chat_id = p_chat and m.user_id <> auth.uid()),
    'banned', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'username', u.username) order by u.username), '[]'::jsonb)
      from public.wc88_group_bans b join public.profiles u on u.id = b.user_id where b.chat_id = p_chat)) end;
$$;

create or replace function public.wc88_group_remove(p_chat uuid, p_user uuid, p_ban boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if not public.wc88_runs_group(p_chat) then raise exception 'Only the owner can do that'; end if;
  if p_user = me then raise exception 'You can''t remove yourself'; end if;
  perform 1 from public.wc3_chats where id = p_chat for update;
  delete from public.wc3_members where chat_id = p_chat and user_id = p_user;
  if not found then raise exception 'They''re not in this group'; end if;
  delete from public.wc_group_roles where chat_id = p_chat and user_id = p_user;
  delete from public.wc61_group_invites where chat_id = p_chat and invitee_id = p_user;
  if p_ban then insert into public.wc88_group_bans (chat_id, user_id) values (p_chat, p_user) on conflict do nothing; end if;
  -- Somebody has to run the group, and the person who was kicked shouldn't get it back by coming back.
  update public.wc3_chats set creator_id = me where id = p_chat and creator_id = p_user;
  if found then delete from public.wc_group_roles where chat_id = p_chat and user_id = me; end if;
end $$;

create or replace function public.wc88_group_unban(p_chat uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not public.wc88_runs_group(p_chat) then raise exception 'Only the owner can do that'; end if;
  delete from public.wc88_group_bans where chat_id = p_chat and user_id = p_user;
end $$;

-- A ban holds however somebody tries to get back in.
create or replace function public.wc88_keep_out() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'wc3_members' then
    if exists (select 1 from public.wc88_group_bans where chat_id = new.chat_id and user_id = new.user_id) then raise exception 'You can''t join this group'; end if;
  elsif new.status = 'pending' and exists (select 1 from public.wc88_group_bans where chat_id = new.chat_id and user_id = new.invitee_id) then
    raise exception 'That person is banned from this group';
  end if;
  return new;
end $$;
drop trigger if exists wc88_keep_out on public.wc3_members;
create trigger wc88_keep_out before insert on public.wc3_members for each row execute function public.wc88_keep_out();
drop trigger if exists wc88_keep_out on public.wc61_group_invites;
create trigger wc88_keep_out before insert or update on public.wc61_group_invites for each row execute function public.wc88_keep_out();

revoke all on function public.wc88_runs_group(uuid), public.wc88_group_people(uuid), public.wc88_group_remove(uuid, uuid, boolean), public.wc88_group_unban(uuid, uuid), public.wc88_keep_out() from public, anon, authenticated;
grant execute on function public.wc88_group_people(uuid), public.wc88_group_remove(uuid, uuid, boolean), public.wc88_group_unban(uuid, uuid) to authenticated, service_role;

-- Lives: the owner and co-owners can take the host out. The live goes on, and the host can't get back in or run it from outside.
create or replace function public.wc70_take_off(p_user uuid, p_live uuid, p_target uuid, p_remove boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.wc70_lives; x public.wc70_people;
begin
  select * into l from public.wc70_lives where id = p_live;
  if not found then raise exception 'This live is over'; end if;
  if p_target = l.host_id and (p_target = p_user or not p_remove or not public.wc70_is_owner(p_user)) then raise exception 'The host can end the live instead'; end if;
  if public.wc70_is_owner(p_target) and p_target <> p_user and not public.wc82_is_top(p_user) then raise exception 'You can''t take off the people who run the app'; end if;
  if not (l.host_id = p_user or public.wc70_is_owner(p_user) or public.is_staff(p_user) or (public.wc72_is_helper(p_user, p_live) and not public.wc72_is_helper(p_target, p_live)) or (p_target = p_user and not p_remove)) then raise exception 'Only the host can do that'; end if;
  if l.host_id = p_user and exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user and role = 'removed') then raise exception 'You were removed from this live'; end if;
  select * into x from public.wc70_people where live_id = p_live and user_id = p_target for update;
  if not found then return null; end if;
  update public.wc70_people set role = case when p_remove or role = 'removed' then 'removed' else 'watching' end, sent = '[]'::jsonb, session_id = case when p_remove then null else session_id end, benched = benched or p_user <> p_target where id = x.id;
  if p_remove then delete from public.wc70_chat where live_id = p_live and user_id = p_target; end if;
  return jsonb_build_object('session', x.session_id, 'mids', (select coalesce(jsonb_agg(t->>'mid'), '[]'::jsonb) from jsonb_array_elements(x.sent) t) || case when p_remove then x.got else '[]'::jsonb end);
end $$;

create or replace function public.wc88_kicked_host() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare lid uuid; boss uuid;
begin
  if tg_table_name = 'wc70_lives' then
    lid := old.id; boss := old.host_id;
    -- Ending it, or starting a new one, which ends this one. A live nobody is in can always be cleared away.
    if not (auth.uid() is not distinct from boss or (old.ended_at is null and new.ended_at is not null and new.end_reason = 'host' and old.beat_at > now() - interval '2 minutes')) then return new; end if;
  else
    lid := new.live_id;
    select host_id into boss from public.wc70_lives where id = lid;
    if boss is distinct from auth.uid() then return new; end if;
  end if;
  if exists (select 1 from public.wc70_people where live_id = lid and user_id = boss and role = 'removed') then
    raise exception 'You were removed from your live. You can start a new one when it''s over';
  end if;
  return new;
end $$;
revoke all on function public.wc88_kicked_host() from public, anon, authenticated;
drop trigger if exists wc88_kicked_host on public.wc70_lives;
create trigger wc88_kicked_host before update on public.wc70_lives for each row execute function public.wc88_kicked_host();
drop trigger if exists wc88_kicked_host on public.wc70_people;
create trigger wc88_kicked_host before update on public.wc70_people for each row when (auth.uid() is not null and auth.uid() <> new.user_id) execute function public.wc88_kicked_host();
