-- Run after the push-notify function is deployed and wc65_push_config() exists. Needs the pg_net extension.
create extension if not exists pg_net with schema extensions;

-- Sends a push when a message or post is created. This must NEVER block or break messaging or posting:
-- every step is wrapped so any failure is swallowed, and the work is only an async HTTP call.
-- Message pushes never contain the message text (it would show on lock screens).
create or replace function public.wc65_push_on_message()
returns trigger language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare recips uuid[]; sender text; secret text;
begin
  begin
    select array_agg(m.user_id) into recips
    from public.wc3_members m
    where m.chat_id = new.chat_id and m.user_id <> new.sender_id
      and exists (select 1 from public.wc65_push_subscriptions s where s.user_id = m.user_id)
      and coalesce((select p.messages from public.wc65_push_prefs p where p.user_id = m.user_id), true)
      and not public.wc3_are_blocked(m.user_id, new.sender_id);
    if recips is not null then
      select username into sender from public.profiles where id = new.sender_id;
      select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
      if secret is not null then
        perform net.http_post(
          url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify',
          headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
          body := jsonb_build_object('recipients', to_jsonb(recips[1:200]), 'title', coalesce('@' || sender, 'New message'), 'body', 'sent you a message', 'url', '/messages', 'tag', 'chat-' || new.chat_id::text)
        );
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end $fn$;

create or replace function public.wc65_push_on_post()
returns trigger language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare recips uuid[]; author text; secret text;
begin
  begin
    if new.status = 'published' and new.kind = 'post' and new.expires_at is null
       and not exists (select 1 from public.profiles where id = new.user_id and suspended) then
      select array_agg(f.follower_id) into recips
      from public.user_follows f
      where f.following_id = new.user_id and f.follower_id <> new.user_id
        and exists (select 1 from public.wc65_push_subscriptions s where s.user_id = f.follower_id)
        and coalesce((select p.posts from public.wc65_push_prefs p where p.user_id = f.follower_id), true)
        and not public.wc3_are_blocked(f.follower_id, new.user_id);
      if recips is not null then
        select username into author from public.profiles where id = new.user_id;
        select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
        if secret is not null then
          perform net.http_post(
            url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify',
            headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
            body := jsonb_build_object('recipients', to_jsonb(recips[1:200]), 'title', coalesce('@' || author, 'New post'), 'body', 'shared a new post', 'url', '/u/' || coalesce(author, ''), 'tag', 'post-' || new.id::text)
          );
        end if;
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end $fn$;

revoke all on function public.wc65_push_on_message() from public, anon, authenticated;
revoke all on function public.wc65_push_on_post() from public, anon, authenticated;

create trigger wc65_push_message after insert on public.wc3_messages for each row execute function public.wc65_push_on_message();
create trigger wc65_push_post_insert after insert on public.posts for each row when (new.status = 'published') execute function public.wc65_push_on_post();
create trigger wc65_push_post_publish after update of status on public.posts for each row when (new.status = 'published' and old.status is distinct from 'published') execute function public.wc65_push_on_post();
