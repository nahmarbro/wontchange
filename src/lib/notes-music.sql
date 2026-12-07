-- Review and test on an isolated Supabase database after notes-storage.sql.
-- Keep the media private. The signed-link server function rechecks visibility.
alter table public.wc_inbox_notes
  add column if not exists music_path text;
