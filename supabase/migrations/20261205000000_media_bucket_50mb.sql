-- Raise the WONTCHANGE media bucket cap to 50 MiB per file.
-- The Supabase project's global Storage limit must also be set to at least 50 MiB.
UPDATE storage.buckets
SET file_size_limit = 52428800
WHERE id = 'media';
