-- Support debate comment notifications and serialize the 10-per-60s limit.
-- The trigger runs in the INSERT transaction; a standalone RPC lock would release too early.

ALTER TABLE public.notifications
  ALTER COLUMN comment_id DROP NOT NULL,
  ADD COLUMN debate_comment_id uuid NULL;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_debate_comment_id_fkey
    FOREIGN KEY (debate_comment_id)
    REFERENCES public.community_debate_comments(id)
    ON DELETE CASCADE;

ALTER TABLE public.notifications
  DROP CONSTRAINT notifications_type_check,
  DROP CONSTRAINT notifications_emoji_type_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_exactly_one_comment_target
    CHECK (num_nonnulls(comment_id, debate_comment_id) = 1),
  ADD CONSTRAINT notifications_type_check
    CHECK (type = ANY (ARRAY['comment_reply'::text, 'comment_reaction'::text, 'comment_mention'::text])),
  ADD CONSTRAINT notifications_emoji_type_check
    CHECK (
      (type = 'comment_reaction' AND emoji IS NOT NULL)
      OR (type IN ('comment_reply'::text, 'comment_mention'::text) AND emoji IS NULL)
    );

CREATE OR REPLACE FUNCTION public.enforce_comment_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
  v_user_id uuid;
  v_count bigint;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'AUTH_REQUIRED';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_user_id::text || ':' || TG_TABLE_NAME, 0)
  );

  IF TG_TABLE_NAME = 'anime_comments' THEN
    SELECT count(*) INTO v_count
    FROM public.anime_comments
    WHERE user_id = v_user_id
      AND created_at >= clock_timestamp() - interval '60 seconds';
  ELSIF TG_TABLE_NAME = 'community_debate_comments' THEN
    SELECT count(*) INTO v_count
    FROM public.community_debate_comments
    WHERE author_id = v_user_id
      AND created_at >= clock_timestamp() - interval '60 seconds';
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'UNSUPPORTED_COMMENT_TABLE';
  END IF;

  IF v_count >= 10 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COMMENT_RATE_LIMITED';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_comment_rate_limit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_comment_rate_limit() TO authenticated;

CREATE TRIGGER anime_comments_rate_limit_before_insert
  BEFORE INSERT ON public.anime_comments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_comment_rate_limit();

CREATE TRIGGER community_debate_comments_rate_limit_before_insert
  BEFORE INSERT ON public.community_debate_comments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_comment_rate_limit();
