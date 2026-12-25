-- Final constraint validation. Run only after a fresh read-only check confirms
-- no existing content violates the target limits.

ALTER TABLE public.anime_comments
  VALIDATE CONSTRAINT anime_comments_content_check;

ALTER TABLE public.community_debate_comments
  VALIDATE CONSTRAINT community_debate_comments_content_check;
