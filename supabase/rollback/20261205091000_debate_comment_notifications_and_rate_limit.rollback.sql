-- Rollback for 20261205091000_debate_comment_notifications_and_rate_limit.sql
-- Refuses to discard debate notifications or mention notifications.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.notifications
    WHERE debate_comment_id IS NOT NULL OR type = 'comment_mention'
  ) THEN
    RAISE EXCEPTION 'Rollback blocked: debate/mention notifications exist; migrate or archive them first.';
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS anime_comments_rate_limit_before_insert ON public.anime_comments;
DROP TRIGGER IF EXISTS community_debate_comments_rate_limit_before_insert ON public.community_debate_comments;
DROP FUNCTION IF EXISTS public.enforce_comment_rate_limit();

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_exactly_one_comment_target,
  DROP CONSTRAINT IF EXISTS notifications_type_check,
  DROP CONSTRAINT IF EXISTS notifications_emoji_type_check,
  DROP CONSTRAINT IF EXISTS notifications_debate_comment_id_fkey,
  DROP COLUMN IF EXISTS debate_comment_id,
  ALTER COLUMN comment_id SET NOT NULL;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
    CHECK (type = ANY (ARRAY['comment_reply'::text, 'comment_reaction'::text])),
  ADD CONSTRAINT notifications_emoji_type_check
    CHECK (
      ((type = 'comment_reaction'::text) AND (emoji IS NOT NULL))
      OR ((type = 'comment_reply'::text) AND (emoji IS NULL))
    );
