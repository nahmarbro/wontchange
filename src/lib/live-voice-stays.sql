-- The iPhone app's own sound stays up when only the page has to connect again (wc108).
-- Run after live-return.sql, and BEFORE the code that comes with it. Replaces wc70_session and wc70_sent, so change those here from now on.

-- The app's sound has a connection of its own. This is the one that counts now, or null when the page does the sound itself.
alter table public.wc70_people add column if not exists sound_session text;

create or replace function public.wc70_session(p_user uuid, p_live uuid, p_send boolean) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('session', p.session_id, 'voice', l.voice, 'sound', p.sound_session)
  from public.wc70_people p join public.wc70_lives l on l.id = p.live_id
  where p.live_id = p_live and p.user_id = p_user and p.session_id is not null and public.wc70_can_watch(p_user, p_live)
    and (not p_send or (p.role = 'stage' and public.wc70_can_talk(p_user, p_live)));
$$;

-- A new connection for the page. True when the app's sound is still the same one: then what it sends and hears stays on the list.
create or replace function public.wc108_session(p_user uuid, p_live uuid, p_session text, p_sound text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.wc70_people; keep boolean; voice jsonb := '[]'; heard jsonb := '[]';
begin
  select * into p from public.wc70_people where live_id = p_live and user_id = p_user for update;
  keep := found and p_sound is not null and coalesce(p.sound_session = p_sound, false);
  if keep then
    select coalesce(jsonb_agg(t), '[]') into voice from jsonb_array_elements(p.sent) t where t->>'kind' = 'audio' and t->>'session' = p_sound;
    select coalesce(jsonb_agg(m), '[]') into heard from jsonb_array_elements(p.got) m where starts_with(m #>> '{}', p_sound || '~');
  end if;
  -- Checks who may watch, and keeps a phone's screen that's still going.
  perform public.wc70_set_session(p_user, p_live, p_session);
  update public.wc70_people set sound_session = case when keep then p_sound end, sent = voice || sent, got = heard where live_id = p_live and user_id = p_user;
  return keep;
end $$;

create or replace function public.wc108_sound(p_user uuid, p_live uuid, p_session text, p_sound text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.wc70_people set sound_session = p_sound where live_id = p_live and user_id = p_user and session_id = p_session and role <> 'removed';
  if not found then raise exception 'The live connection had a problem. Try again.'; end if;
end $$;

-- As in live-return.sql, and a camera that connects again doesn't push the app's voice off the list.
create or replace function public.wc70_sent(p_user uuid, p_live uuid, p_session text, p_tracks jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare share jsonb; voice jsonb; screen jsonb; tracks jsonb := p_tracks;
begin
  select public.wc106_share(sent, share_at), (select t from jsonb_array_elements(sent) t where t->>'kind' = 'audio' and t->>'session' = sound_session limit 1)
    into share, voice from public.wc70_people where live_id = p_live and user_id = p_user for update;
  select t into screen from jsonb_array_elements(share) t where t->>'kind' = 'video' limit 1;
  if screen is not null and exists (select 1 from jsonb_array_elements(p_tracks) t where t->>'kind' = 'video') and not exists (select 1 from jsonb_array_elements(p_tracks) t where t->>'kind' = 'video' and t ? 'session') then
    select jsonb_agg(case when t->>'kind' = 'video' then screen || jsonb_build_object('mid', t->>'mid', 'was', jsonb_build_object('mid', t->>'mid', 'name', t->>'name')) else t end) into tracks
      from jsonb_array_elements(p_tracks) t where t->>'kind' <> 'screen';
    tracks := tracks || coalesce((select jsonb_agg(t) from jsonb_array_elements(share) t where t->>'kind' = 'screen'), '[]'::jsonb);
  end if;
  if voice is not null and not exists (select 1 from jsonb_array_elements(p_tracks) t where t->>'kind' = 'audio') then tracks := jsonb_build_array(voice) || tracks; end if;
  update public.wc70_people set sent = tracks where live_id = p_live and user_id = p_user and role = 'stage' and session_id = p_session and public.wc70_can_talk(p_user, p_live);
  return found;
end $$;

revoke all on function public.wc70_session(uuid, uuid, boolean), public.wc70_sent(uuid, uuid, text, jsonb), public.wc108_session(uuid, uuid, text, text), public.wc108_sound(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.wc70_session(uuid, uuid, boolean), public.wc70_sent(uuid, uuid, text, jsonb), public.wc108_session(uuid, uuid, text, text), public.wc108_sound(uuid, uuid, text, text) to service_role;
