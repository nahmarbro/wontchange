-- Message reactions and replies. Reads are member-only through RLS; every write goes through a checked RPC.
create table public.wc65_message_reactions (
  message_id uuid not null references public.wc3_messages(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','😂','👍','🔥','😮','😢')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index wc65_reactions_chat on public.wc65_message_reactions (chat_id);
alter table public.wc65_message_reactions enable row level security;
revoke all on public.wc65_message_reactions from public, anon, authenticated;
grant select on public.wc65_message_reactions to authenticated;
grant select, insert, update, delete on public.wc65_message_reactions to service_role;
create policy wc65_reactions_read on public.wc65_message_reactions for select to authenticated
  using (public.wc3_is_member(chat_id));

create table public.wc65_message_replies (
  message_id uuid primary key references public.wc3_messages(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  reply_to uuid references public.wc3_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  check (reply_to is distinct from message_id)
);
create index wc65_replies_chat on public.wc65_message_replies (chat_id);
alter table public.wc65_message_replies enable row level security;
revoke all on public.wc65_message_replies from public, anon, authenticated;
grant select on public.wc65_message_replies to authenticated;
grant select, insert, update, delete on public.wc65_message_replies to service_role;
create policy wc65_replies_read on public.wc65_message_replies for select to authenticated
  using (public.wc3_is_member(chat_id));

create or replace function public.wc65_react(p_message uuid, p_emoji text, p_on boolean)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); m record;
begin
  perform public.wc61_assert_active();
  select id, chat_id, sender_id into m from public.wc3_messages where id = p_message;
  if not found or not public.wc61_member_exists(m.chat_id, me) then raise exception 'Message unavailable'; end if;
  if p_emoji not in ('❤️','😂','👍','🔥','😮','😢') then raise exception 'Unsupported reaction'; end if;
  if p_on then
    if m.sender_id is not null and public.wc3_are_blocked(me, m.sender_id) then raise exception 'Message unavailable'; end if;
    if (select count(*) from public.wc65_message_reactions where message_id = p_message and user_id = me and emoji <> p_emoji) >= 4 then
      raise exception 'You can add up to 4 reactions to a message';
    end if;
    insert into public.wc65_message_reactions (message_id, chat_id, user_id, emoji) values (p_message, m.chat_id, me, p_emoji) on conflict do nothing;
  else
    delete from public.wc65_message_reactions where message_id = p_message and user_id = me and emoji = p_emoji;
  end if;
end
$fn$;

create or replace function public.wc65_set_reply(p_message uuid, p_reply_to uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); m record; o record;
begin
  perform public.wc61_assert_active();
  select id, chat_id, sender_id, created_at into m from public.wc3_messages where id = p_message;
  if not found or m.sender_id is distinct from me or not public.wc61_member_exists(m.chat_id, me) then raise exception 'Message unavailable'; end if;
  if m.created_at < now() - interval '2 minutes' then raise exception 'Too late to mark this message as a reply'; end if;
  select id, chat_id into o from public.wc3_messages where id = p_reply_to;
  if not found or o.chat_id <> m.chat_id or o.id = m.id then raise exception 'Message unavailable'; end if;
  insert into public.wc65_message_replies (message_id, chat_id, reply_to) values (m.id, m.chat_id, o.id) on conflict do nothing;
end
$fn$;

revoke all on function public.wc65_react(uuid, text, boolean) from public, anon;
revoke all on function public.wc65_set_reply(uuid, uuid) from public, anon;
grant execute on function public.wc65_react(uuid, text, boolean) to authenticated;
grant execute on function public.wc65_set_reply(uuid, uuid) to authenticated;
