-- The soundboard when the iPhone app runs a live's sound (wc107). Run after live-extras.sql, custom-sounds.sql and one-live.sql. Additive.
-- The page has no microphone there to mix a sound into, so everybody in the live is told what to play and their own phone plays it.
-- Only the database can say so: people can listen on this channel, and there's no rule that lets anybody write to it.
alter table public.wc70_people add column if not exists sound_at timestamptz; -- their last sound, so nobody can hammer it

create or replace function public.wc107_may_hear(p_topic text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return auth.uid() is not null and p_topic ~ '^live-sound-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and public.wc70_can_watch(auth.uid(), substr(p_topic, 12)::uuid);
end $$;
revoke all on function public.wc107_may_hear(text) from public, anon;
grant execute on function public.wc107_may_hear(text) to authenticated;

drop policy if exists wc107_hear_live_sounds on realtime.messages;
create policy wc107_hear_live_sounds on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) like 'live-sound-%' and public.wc107_may_hear((select realtime.topic())));

-- No sound means stop yours. The app's server calls this, and it has already checked who owns a custom sound.
create or replace function public.wc107_sound(p_user uuid, p_live uuid, p_sound text, p_url text, p_loud real) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.wc70_people; l public.wc70_lives;
begin
  perform public.wc67_assert_user(p_user);
  select * into l from public.wc70_lives where id = p_live and ended_at is null;
  if not found then raise exception 'This live is over'; end if;
  select * into p from public.wc70_people where live_id = p_live and user_id = p_user for update;
  if not found or p.role <> 'stage' or not public.wc70_can_talk(p_user, p_live) then raise exception 'You have to be up on the panel to play sounds'; end if;
  if p_sound is not null then
    if p.muted then raise exception 'The host muted you, so sounds are off too'; end if;
    if not l.allow_sounds and not (l.host_id = p_user or public.wc70_is_owner(p_user)) then raise exception 'The host turned the soundboard off'; end if;
    if p.sound_at > now() - interval '1 second' then raise exception 'One sound at a time'; end if;
    update public.wc70_people set sound_at = now() where id = p.id;
  end if;
  perform realtime.send(jsonb_build_object('by', p_user, 'sound', p_sound, 'url', p_url, 'loud', greatest(0, least(1, coalesce(p_loud, 0.6)))), 'sound', 'live-sound-' || p_live::text, true);
end $$;
revoke all on function public.wc107_sound(uuid, uuid, text, text, real) from public, anon, authenticated;
grant execute on function public.wc107_sound(uuid, uuid, text, text, real) to service_role;
