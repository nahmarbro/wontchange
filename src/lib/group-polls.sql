-- Group polls. Reads are member-only via RLS; every write goes through a checked RPC.
create table public.wc65_polls (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  creator_id uuid references public.profiles(id) on delete set null,
  question text not null check (char_length(btrim(question)) between 1 and 120),
  multi boolean not null default false,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index wc65_polls_chat on public.wc65_polls (chat_id, created_at desc);
create table public.wc65_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.wc65_polls(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  position integer not null
);
create index wc65_poll_options_poll on public.wc65_poll_options (poll_id);
create table public.wc65_poll_votes (
  option_id uuid not null references public.wc65_poll_options(id) on delete cascade,
  poll_id uuid not null references public.wc65_polls(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create index wc65_poll_votes_poll on public.wc65_poll_votes (poll_id);
do $$ declare t text; begin
  foreach t in array array['wc65_polls','wc65_poll_options','wc65_poll_votes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.wc3_is_member(chat_id))', t || '_read', t);
  end loop;
end $$;

create or replace function public.wc65_create_poll(p_chat uuid, p_question text, p_options text[], p_multi boolean)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); pid uuid; i int; lbl text; n int;
begin
  perform public.wc61_assert_active();
  if not public.wc61_member_exists(p_chat, me) then raise exception 'Conversation unavailable'; end if;
  if not exists (select 1 from public.wc3_chats where id = p_chat and kind = 'group') then raise exception 'Polls are for group chats'; end if;
  if p_options is null then raise exception 'A poll needs 2 to 6 options'; end if;
  n := coalesce(array_length(p_options, 1), 0);
  if n < 2 or n > 6 then raise exception 'A poll needs 2 to 6 options'; end if;
  if (select count(*) from public.wc65_polls where chat_id = p_chat and closed_at is null) >= 5 then
    raise exception 'This chat already has 5 open polls. Close one first.';
  end if;
  for i in 1..n loop
    lbl := btrim(coalesce(p_options[i], ''));
    if char_length(lbl) < 1 or char_length(lbl) > 60 then raise exception 'Each option must be 1 to 60 characters'; end if;
  end loop;
  if (select count(distinct lower(btrim(o))) from unnest(p_options) o) <> n then raise exception 'Options must be different'; end if;
  insert into public.wc65_polls (chat_id, creator_id, question, multi) values (p_chat, me, btrim(p_question), coalesce(p_multi, false)) returning id into pid;
  for i in 1..n loop
    insert into public.wc65_poll_options (poll_id, chat_id, label, position) values (pid, p_chat, btrim(p_options[i]), i);
  end loop;
  return pid;
end
$fn$;

create or replace function public.wc65_vote(p_option uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); o record; pl record;
begin
  perform public.wc61_assert_active();
  select id, poll_id, chat_id into o from public.wc65_poll_options where id = p_option;
  if not found or not public.wc61_member_exists(o.chat_id, me) then raise exception 'Poll unavailable'; end if;
  select id, multi, closed_at into pl from public.wc65_polls where id = o.poll_id;
  if pl.closed_at is not null then raise exception 'This poll is closed'; end if;
  if p_on then
    if not pl.multi then delete from public.wc65_poll_votes where poll_id = o.poll_id and user_id = me and option_id <> o.id; end if;
    insert into public.wc65_poll_votes (option_id, poll_id, chat_id, user_id) values (o.id, o.poll_id, o.chat_id, me) on conflict do nothing;
  else
    delete from public.wc65_poll_votes where option_id = o.id and user_id = me;
  end if;
end
$fn$;

create or replace function public.wc65_close_poll(p_poll uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); pl record; allowed boolean;
begin
  perform public.wc61_assert_active();
  select id, chat_id, creator_id into pl from public.wc65_polls where id = p_poll;
  if not found or not public.wc61_member_exists(pl.chat_id, me) then raise exception 'Poll unavailable'; end if;
  allowed := pl.creator_id = me
    or exists (select 1 from public.wc3_chats where id = pl.chat_id and creator_id = me)
    or exists (select 1 from public.wc_group_roles where chat_id = pl.chat_id and user_id = me and role = 'moderator');
  if not allowed then raise exception 'Only the poll creator or a group moderator can close this poll'; end if;
  update public.wc65_polls set closed_at = coalesce(closed_at, now()) where id = p_poll;
end
$fn$;

revoke all on function public.wc65_create_poll(uuid, text, text[], boolean) from public, anon;
revoke all on function public.wc65_vote(uuid, boolean) from public, anon;
revoke all on function public.wc65_close_poll(uuid) from public, anon;
grant execute on function public.wc65_create_poll(uuid, text, text[], boolean) to authenticated;
grant execute on function public.wc65_vote(uuid, boolean) to authenticated;
grant execute on function public.wc65_close_poll(uuid) to authenticated;
