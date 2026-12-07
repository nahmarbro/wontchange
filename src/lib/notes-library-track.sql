-- Notes can use a song from the shared music library. Applied to production as wc65_notes_library_track.
alter table public.wc_inbox_notes add column if not exists track_id uuid references public.wc3_tracks(id) on delete set null;
