-- Delete a chat for every member, after verifying the caller is a member.
-- The existing foreign keys cascade to wc3_members, wc3_messages and wc6_chat_preferences.
create or replace function public.wc3_delete_chat_for_everyone(p_chat uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  delete from public.wc3_chats as c
  where c.id = p_chat
    and exists (
      select 1
      from public.wc3_members as m
      where m.chat_id = c.id
        and m.user_id = v_user_id
    );

  if not found then
    raise exception 'Chat not found or you are not a member';
  end if;
end;
$function$;

revoke all on function public.wc3_delete_chat_for_everyone(uuid) from public;
grant execute on function public.wc3_delete_chat_for_everyone(uuid) to authenticated;

-- Publish chat deletions so all open inboxes can refresh immediately.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'wc3_chats'
  ) then
    alter publication supabase_realtime add table public.wc3_chats;
  end if;
end;
$$;
