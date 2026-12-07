-- Group events with RSVPs. Reads are member-only via RLS; every write goes through a checked RPC.
create table public.wc65_events (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  creator_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  place text check (place is null or char_length(btrim(place)) between 1 and 80),
  starts_at timestamptz not null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index wc65_events_chat on public.wc65_events (chat_id, starts_at);
create table public.wc65_event_rsvps (
  event_id uuid not null references public.wc65_events(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('going','maybe','no')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index wc65_event_rsvps_event on public.wc65_event_rsvps (event_id);
do $$ declare t text; begin
  foreach t in array array['wc65_events','wc65_event_rsvps'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.wc3_is_member(chat_id))', t || '_read', t);
  end loop;
end $$;

create or replace function public.wc65_create_event(p_chat uuid, p_title text, p_place text, p_starts timestamptz)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); eid uuid; place text := nullif(btrim(coalesce(p_place, '')), '');
begin
  perform public.wc61_assert_active();
  if not public.wc61_member_exists(p_chat, me) then raise exception 'Conversation unavailable'; end if;
  if not exists (select 1 from public.wc3_chats where id = p_chat and kind = 'group') then raise exception 'Events are for group chats'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then raise exception 'Give the event a title (up to 80 characters)'; end if;
  if place is not null and char_length(place) > 80 then raise exception 'The place can be up to 80 characters'; end if;
  if p_starts is null or p_starts < now() - interval '5 minutes' then raise exception 'Pick a time in the future'; end if;
  if p_starts > now() + interval '1 year' then raise exception 'Pick a time within the next year'; end if;
  if (select count(*) from public.wc65_events where chat_id = p_chat and cancelled_at is null and starts_at >= now()) >= 5 then
    raise exception 'This chat already has 5 upcoming events. Cancel one first.';
  end if;
  insert into public.wc65_events (chat_id, creator_id, title, place, starts_at) values (p_chat, me, btrim(p_title), place, p_starts) returning id into eid;
  insert into public.wc65_event_rsvps (event_id, chat_id, user_id, status) values (eid, p_chat, me, 'going');
  return eid;
end
$fn$;

create or replace function public.wc65_rsvp(p_event uuid, p_status text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); e record;
begin
  perform public.wc61_assert_active();
  select id, chat_id, starts_at, cancelled_at into e from public.wc65_events where id = p_event;
  if not found or not public.wc61_member_exists(e.chat_id, me) then raise exception 'Event unavailable'; end if;
  if e.cancelled_at is not null then raise exception 'This event was cancelled'; end if;
  if e.starts_at < now() - interval '1 day' then raise exception 'This event is over'; end if;
  if p_status is null then
    delete from public.wc65_event_rsvps where event_id = e.id and user_id = me;
  elsif p_status in ('going','maybe','no') then
    insert into public.wc65_event_rsvps (event_id, chat_id, user_id, status) values (e.id, e.chat_id, me, p_status)
    on conflict (event_id, user_id) do update set status = excluded.status, updated_at = now();
  else
    raise exception 'Choose going, maybe or no';
  end if;
end
$fn$;

create or replace function public.wc65_cancel_event(p_event uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid(); e record; allowed boolean;
begin
  perform public.wc61_assert_active();
  select id, chat_id, creator_id into e from public.wc65_events where id = p_event;
  if not found or not public.wc61_member_exists(e.chat_id, me) then raise exception 'Event unavailable'; end if;
  allowed := e.creator_id = me
    or exists (select 1 from public.wc3_chats where id = e.chat_id and creator_id = me)
    or exists (select 1 from public.wc_group_roles where chat_id = e.chat_id and user_id = me and role = 'moderator');
  if not allowed then raise exception 'Only the event creator or a group moderator can cancel this event'; end if;
  update public.wc65_events set cancelled_at = coalesce(cancelled_at, now()) where id = e.id;
end
$fn$;

revoke all on function public.wc65_create_event(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.wc65_rsvp(uuid, text) from public, anon;
revoke all on function public.wc65_cancel_event(uuid) from public, anon;
grant execute on function public.wc65_create_event(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.wc65_rsvp(uuid, text) to authenticated;
grant execute on function public.wc65_cancel_event(uuid) to authenticated;
