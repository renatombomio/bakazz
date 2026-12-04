-- Rollback for validation only: return the same checks to NOT VALID state.

ALTER TABLE public.anime_comments
  DROP CONSTRAINT IF EXISTS anime_comments_content_check,
  ADD CONSTRAINT anime_comments_content_check
    CHECK (char_length(btrim(content)) BETWEEN 1 AND 500) NOT VALID;

ALTER TABLE public.community_debate_comments
  DROP CONSTRAINT IF EXISTS community_debate_comments_content_check,
  ADD CONSTRAINT community_debate_comments_content_check
    CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000) NOT VALID;
