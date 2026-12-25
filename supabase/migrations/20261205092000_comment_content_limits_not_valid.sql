-- Tighten content limits. NOT VALID skips the initial table scan but enforces
-- the new limits for every subsequent INSERT/UPDATE immediately.
-- Development audit on 2026-12-05: anime rows=7 max=28; debate rows=3 max=57.

ALTER TABLE public.anime_comments
  DROP CONSTRAINT anime_comments_content_check,
  ADD CONSTRAINT anime_comments_content_check
    CHECK (char_length(btrim(content)) BETWEEN 1 AND 500) NOT VALID;

ALTER TABLE public.community_debate_comments
  DROP CONSTRAINT community_debate_comments_content_check,
  ADD CONSTRAINT community_debate_comments_content_check
    CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000) NOT VALID;
