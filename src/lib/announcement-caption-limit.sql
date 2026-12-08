-- Owner announcements are expiring posts with a 12-character marker.
ALTER TABLE public.posts
  DROP CONSTRAINT posts_caption_check,
  ADD CONSTRAINT posts_caption_check CHECK (
    char_length(caption) <= 2200
    OR (
      kind = 'post'
      AND expires_at IS NOT NULL
      AND right(caption, 12) = E'\n\n#appupdate'
      AND char_length(caption) <= 10012
    )
  );
