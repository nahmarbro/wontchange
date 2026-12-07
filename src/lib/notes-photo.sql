-- Review and test in an isolated Supabase project after notes-storage.sql.
alter table public.wc_inbox_notes add column if not exists photo_path text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('note-photos', 'note-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

-- Only immutable uploads in the member's own directory. Reads go through the
-- authenticated Notes handlers after audience, blocking and expiry checks.
create policy note_photo_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'note-photos'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
);
