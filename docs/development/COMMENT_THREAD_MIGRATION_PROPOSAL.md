# CommentThread migration proposal

Status: proposal only. No SQL has been applied. Target: Supabase Development first, after explicit approval. Production remains untouched.

## Findings from Development

- `anime_comments.parent_comment_id` references `anime_comments.id` with `ON DELETE CASCADE`.
- `community_debate_comments.parent_comment_id` references `(id, debate_id)` with `ON DELETE CASCADE`.
- Therefore, hard-deleting a root comment deletes its entire reply tree in both tables. The UI/API must switch to soft deletion; the foreign keys remain as a final integrity guard.
- `anime_comments` currently enforces 1–1000 characters. `community_debate_comments` enforces 1–1500.
- `community_debate_comments.status` already supports `visible`, `hidden`, and `removed`; the table has no UPDATE policy for authors.
- `anime_comments` already has an UPDATE policy for its author.
- Existing rate-limit indexes already exist: `anime_comments_user_created_idx (user_id, created_at DESC)` and `community_debate_comments_author_idx (author_id, created_at DESC)`. No additional rate-limit index is needed.
- `notifications.comment_id` is NOT NULL and references only `anime_comments(id)`. Existing notification types are `comment_reply` and `comment_reaction`. The current notification feed joins only anime comments, so debate comment notifications cannot currently be represented.
- Anime comment reactions have their own table. Debate comments have no comment-level reaction table.

## Proposed schema changes (approval required)

### 1. Stable reply mention

Add nullable `reply_to_user_id uuid` to both `public.anime_comments` and `public.community_debate_comments`, with a foreign key to `public.profiles(id) ON DELETE SET NULL`.

For replies to a reply, the API normalizes `parent_comment_id` to the root comment and stores the original target author's ID in `reply_to_user_id`. For replies directly to a root, `reply_to_user_id` can remain null; the root author is already the reply target. Existing rows remain valid and need no data backfill. The UI resolves the current handle from the profile relation and renders the mention separately from comment content.

### 2. Soft deletion

- Add nullable `deleted_at timestamptz` to `public.anime_comments`. The API sets it instead of deleting the row; the UI/API masks content as localized “Comentario eliminado” / “Comment deleted”. Replies and reactions remain attached.
- For `public.community_debate_comments`, reuse existing `status='removed'` and mask content in reads. Add an author-only UPDATE policy that permits the soft-delete operation while preserving ownership. No hard delete is used by the user-facing endpoint.
- Keep the existing cascading FKs unchanged. They apply only to hard deletion (for example, account cleanup), not ordinary comment removal.

### 3. 500-character limit

Replace:
- `anime_comments_content_check`: 1–1000 -> 1–500.
- `community_debate_comments_content_check`: 1–1500 -> 1–500.

The API validates the same 500-character maximum before insert and edit.

### 4. Cursor pagination

Add deterministic composite indexes for root and reply pages, ordered by `(created_at, id)`:
- Anime roots: `(anime_id, created_at DESC, id DESC) WHERE parent_comment_id IS NULL`.
- Anime replies: `(parent_comment_id, created_at ASC, id ASC) WHERE parent_comment_id IS NOT NULL`.
- Debate roots: `(debate_id, created_at DESC, id DESC) WHERE parent_comment_id IS NULL AND status='visible'`.
- Debate replies: `(parent_comment_id, created_at ASC, id ASC) WHERE parent_comment_id IS NOT NULL AND status='visible'`.

The API returns a cursor containing the last row's `created_at` and `id`; root comments are paged separately from replies. The component initially renders two replies per root and fetches five more per “Ver más respuestas”.

### 5. Debate comment reactions

Create `public.community_debate_comment_reactions` with:
- `id uuid primary key default gen_random_uuid()`
- `comment_id uuid not null references public.community_debate_comments(id) ON DELETE CASCADE`
- `user_id uuid not null references public.profiles(id) ON DELETE CASCADE`
- `created_at timestamptz not null default now()`
- `unique(comment_id, user_id)`
- RLS: public read of reactions attached to visible comments; authenticated users may insert/delete only their own reaction, and only for a visible comment in a published debate.

This gives the shared component a reaction adapter for both contexts while retaining separate comment tables.

### 6. Notifications for both contexts

- Make `notifications.comment_id` nullable (preserving existing anime notification rows).
- Add nullable `notifications.debate_comment_id uuid` referencing `community_debate_comments(id) ON DELETE CASCADE`.
- Add a check requiring exactly one of `comment_id` or `debate_comment_id` to be non-null.
- Keep the existing `comment_reply` / `comment_reaction` types and emoji constraints.
- Update the notification API/feed to join the appropriate comment table and build the anime or debate deep link.

When a user replies to a reply, send one notification to the mentioned reply author and one to the root comment author, deduplicating when they are the same person. When replying directly to a root, notify the root author. Do not notify the actor. Reactions notify the comment author as today.

## Rate limiting

The API counts rows by authenticated author in the previous 60 seconds, across roots and replies, and rejects the 11th comment with a specific `RATE_LIMITED` response. The two existing author/time indexes above support these lookups. No Redis, Vercel KV, or new service is introduced.

Note: a plain count-then-insert can admit a small burst if multiple requests from the same account arrive concurrently. If strict serialization under concurrent requests is required, that needs a small database function/transactional lock and a separate approval; it is not silently added to this proposal.

## Policies and deployment boundary

The migration will include only the minimum required column, constraint, index, reaction-table, notification-FK/check, and debate-comment soft-delete policy changes. No auth, middleware, storage, or production changes. No migration will be applied until explicitly approved. Preview runtime verification of the new API requires the approved Development schema to be applied first.
