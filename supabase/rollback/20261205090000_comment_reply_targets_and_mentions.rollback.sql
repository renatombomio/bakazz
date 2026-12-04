-- Rollback for 20261205090000_comment_reply_targets_and_mentions.sql

DROP POLICY IF EXISTS comment_mentions_insert_as_comment_author ON public.comment_mentions;
DROP POLICY IF EXISTS comment_mentions_read_visible_comments ON public.comment_mentions;
DROP TABLE IF EXISTS public.comment_mentions;

ALTER TABLE public.anime_comments
  DROP CONSTRAINT IF EXISTS anime_comments_reply_to_user_id_fkey,
  DROP COLUMN IF EXISTS reply_to_user_id;

ALTER TABLE public.community_debate_comments
  DROP CONSTRAINT IF EXISTS community_debate_comments_reply_to_user_id_fkey,
  DROP COLUMN IF EXISTS reply_to_user_id;
