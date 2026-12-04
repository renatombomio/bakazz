-- Rollback for 20261205092000_comment_content_limits_not_valid.sql
-- Restores the existing Development limits: anime 1000, debate 1500.

ALTER TABLE public.anime_comments
  DROP CONSTRAINT IF EXISTS anime_comments_content_check,
  ADD CONSTRAINT anime_comments_content_check
    CHECK (char_length(btrim(content)) >= 1 AND char_length(btrim(content)) <= 1000);

ALTER TABLE public.community_debate_comments
  DROP CONSTRAINT IF EXISTS community_debate_comments_content_check,
  ADD CONSTRAINT community_debate_comments_content_check
    CHECK (char_length(btrim(content)) >= 1 AND char_length(btrim(content)) <= 1500);
