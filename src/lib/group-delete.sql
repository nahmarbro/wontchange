-- Deletes a group chat for everybody in it. Only the person who runs the group can, and never a direct message.
-- Everything in the chat goes with it, because every table points at wc3_chats with "on delete cascade".
-- Gives back the files that were in it, so the app can delete those too.
create or replace function public.wc95_delete_group(p_chat uuid, p_title text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.wc3_chats; files jsonb;
begin
  perform public.wc61_assert_active();
  select * into c from public.wc3_chats where id = p_chat and kind = 'group' for update;
  if not found or c.creator_id is distinct from me or not public.wc61_member_exists(p_chat, me) then raise exception 'Only the group''s creator can delete it'; end if;
  if btrim(coalesce(p_title, '')) <> btrim(coalesce(c.title, '')) then raise exception 'That''s not the group''s name'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('bucket', f.bucket, 'path', f.path)), '[]'::jsonb) into files from (
    select 'wc3-voice' as bucket, voice_path as path from public.wc3_messages where chat_id = p_chat and voice_path is not null
    union select 'media', attachment_path from public.wc3_messages where chat_id = p_chat and split_part(attachment_path, '/', 2) = 'wc64-chat'
    union select 'chat-backgrounds', photo_path from public.wc_chat_backgrounds where chat_id = p_chat
    union select 'group-pictures', photo_path from public.wc_group_pictures where chat_id = p_chat
    union select 'group-pictures', photo_path from public.wc69_stickers where chat_id = p_chat
    union select 'group-pictures', photo_path from public.wc72_doodles where chat_id = p_chat) f where f.path is not null;
  delete from public.wc3_chats where id = p_chat;
  return files;
end $$;
revoke all on function public.wc95_delete_group(uuid, text) from public, anon;
grant execute on function public.wc95_delete_group(uuid, text) to authenticated;
