-- Comment reply targets and validated mention storage.
-- Additive only: does not modify existing comment content or auth policies.

ALTER TABLE public.anime_comments
  ADD COLUMN reply_to_user_id uuid NULL,
  ADD CONSTRAINT anime_comments_reply_to_user_id_fkey
    FOREIGN KEY (reply_to_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.community_debate_comments
  ADD COLUMN reply_to_user_id uuid NULL,
  ADD CONSTRAINT community_debate_comments_reply_to_user_id_fkey
    FOREIGN KEY (reply_to_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE TABLE public.comment_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anime_comment_id uuid NULL REFERENCES public.anime_comments(id) ON DELETE CASCADE,
  debate_comment_id uuid NULL REFERENCES public.community_debate_comments(id) ON DELETE CASCADE,
  mentioned_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comment_mentions_exactly_one_comment
    CHECK (num_nonnulls(anime_comment_id, debate_comment_id) = 1)
);

CREATE UNIQUE INDEX comment_mentions_anime_user_uidx
  ON public.comment_mentions (anime_comment_id, mentioned_user_id)
  WHERE anime_comment_id IS NOT NULL;
CREATE UNIQUE INDEX comment_mentions_debate_user_uidx
  ON public.comment_mentions (debate_comment_id, mentioned_user_id)
  WHERE debate_comment_id IS NOT NULL;
CREATE INDEX comment_mentions_mentioned_user_created_idx
  ON public.comment_mentions (mentioned_user_id, created_at DESC);

ALTER TABLE public.comment_mentions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.comment_mentions TO anon, authenticated;
GRANT INSERT ON public.comment_mentions TO authenticated;

CREATE POLICY comment_mentions_read_visible_comments
  ON public.comment_mentions FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = comment_mentions.mentioned_user_id
        AND p.is_private = false
    )
    AND
    (
      (
      anime_comment_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.anime_comments c
        WHERE c.id = comment_mentions.anime_comment_id
      )
    )
    OR
    (
      debate_comment_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.community_debate_comments c
        WHERE c.id = comment_mentions.debate_comment_id
          AND c.status = 'visible'
      )
    )
  );

CREATE POLICY comment_mentions_insert_as_comment_author
  ON public.comment_mentions FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = comment_mentions.mentioned_user_id
        AND p.is_private = false
    )
    AND
    (
      (
        anime_comment_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.anime_comments c
          WHERE c.id = comment_mentions.anime_comment_id
            AND c.user_id = auth.uid()
        )
      )
      OR
      (
        debate_comment_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.community_debate_comments c
          WHERE c.id = comment_mentions.debate_comment_id
            AND c.author_id = auth.uid()
        )
      )
    )
  );
