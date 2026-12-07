-- Pinned messages (up to 3 per chat). Anyone in a direct chat can pin; in a group only the creator and moderators can.
create table public.wc65_pinned_messages (
  message_id uuid primary key references public.wc3_messages(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  pinned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index wc65_pinned_chat on public.wc65_pinned_messages (chat_id, created_at desc);
alter table public.wc65_pinned_messages enable row level security;
revoke all on public.wc65_pinned_messages from public, anon, authenticated;
grant select on public.wc65_pinned_messages to authenticated;
grant select, insert, update, delete on public.wc65_pinned_messages to service_role;
create policy wc65_pinned_read on public.wc65_pinned_messages for select to authenticated using (public.wc3_is_member(chat_id));

create or replace function public.wc65_can_pin(p_chat uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
  select public.wc61_member_exists(p_chat, auth.uid()) and exists (
    select 1 from public.wc3_chats c
    where c.id = p_chat
      and (c.kind <> 'group'
           or c.creator_id = auth.uid()
           or exists (select 1 from public.wc_group_roles g where g.chat_id = c.id and g.user_id = auth.uid() and g.role = 'moderator'))
  )
$fn$;

create or replace function public.wc65_pin_message(p_message uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); m record;
begin
  perform public.wc61_assert_active();
  select id, chat_id into m from public.wc3_messages where id = p_message;
  if not found or not public.wc61_member_exists(m.chat_id, me) then raise exception 'Message unavailable'; end if;
  if not public.wc65_can_pin(m.chat_id) then raise exception 'Only the group creator or a moderator can pin messages'; end if;
  if p_on then
    if (select count(*) from public.wc65_pinned_messages where chat_id = m.chat_id and message_id <> m.id) >= 3 then
      raise exception 'You can pin up to 3 messages. Unpin one first.';
    end if;
    insert into public.wc65_pinned_messages (message_id, chat_id, pinned_by) values (m.id, m.chat_id, me) on conflict do nothing;
  else
    delete from public.wc65_pinned_messages where message_id = m.id;
  end if;
end
$fn$;

revoke all on function public.wc65_can_pin(uuid) from public, anon;
revoke all on function public.wc65_pin_message(uuid, boolean) from public, anon;
grant execute on function public.wc65_can_pin(uuid) to authenticated;
grant execute on function public.wc65_pin_message(uuid, boolean) to authenticated;
