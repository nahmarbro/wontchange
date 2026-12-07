-- Push configuration lives in Supabase Vault (never in code or the browser). Only the service role can read it.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'wc65_push_secret', 'Shared secret between the database triggers and the push-notify function')
where not exists (select 1 from vault.secrets where name = 'wc65_push_secret');

create or replace function public.wc65_push_config()
returns jsonb language sql security definer set search_path to 'public', 'vault', 'pg_temp'
as $fn$
  select jsonb_build_object(
    'secret', (select decrypted_secret from vault.decrypted_secrets where name = 'wc65_push_secret'),
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'wc65_vapid_public'),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'wc65_vapid_private'))
$fn$;

-- Stores a freshly generated VAPID key pair once; later calls keep the existing pair.
create or replace function public.wc65_push_store_vapid(p_public text, p_private text)
returns void language plpgsql security definer set search_path to 'public', 'vault', 'pg_temp'
as $fn$
begin
  if exists (select 1 from vault.secrets where name = 'wc65_vapid_public') then return; end if;
  perform vault.create_secret(p_public, 'wc65_vapid_public');
  perform vault.create_secret(p_private, 'wc65_vapid_private');
end $fn$;

revoke all on function public.wc65_push_config() from public, anon, authenticated;
revoke all on function public.wc65_push_store_vapid(text, text) from public, anon, authenticated;
grant execute on function public.wc65_push_config() to service_role;
grant execute on function public.wc65_push_store_vapid(text, text) to service_role;
