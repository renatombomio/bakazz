# CommentThread migration proposal

Status: proposal only. No SQL has been applied. Target: Supabase Development first, after explicit approval. Production remains untouched.

## Findings from Development

- `anime_comments.parent_comment_id` references `anime_comments.id` with `ON DELETE CASCADE`.
- `community_debate_comments.parent_comment_id` references `(id, debate_id)` with `ON DELETE CASCADE`.
- Therefore, hard-deleting a root comment deletes its entire reply tree in both tables. The UI/API must switch to soft deletion; the foreign keys remain as a final integrity guard.
- `anime_comments` currently enforces 1–1000 characters. `community_debate_comments` enforces 1–1500. A read-only check on Development found 7 anime comments (maximum 28 characters; none above 500) and 0 debate comments.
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

### 3. Context-specific character limits

- Anime ficha comments: 1–500 characters (`anime_comments_content_check`, currently 1–1000).
- Debate comments: 1–1000 characters (`community_debate_comments_content_check`, currently 1–1500).

Before applying either constraint, run a read-only maximum-length check. On Development at proposal time, anime comments had max 28 characters across 7 rows and 0 rows over 500; debate comments had 0 rows. Add the replacement checks as `NOT VALID`, then validate them in a separate final migration step after rechecking existing rows. `NOT VALID` enforces the rule for new/updated rows immediately while deferring validation of historical rows. API validation uses 500 for anime and 1000 for debates.

### 4. Cursor pagination

Add deterministic composite indexes for root and reply pages, ordered by `(created_at, id)`:
- Anime roots: `(anime_id, created_at DESC, id DESC) WHERE parent_comment_id IS NULL`.
- Anime replies: `(parent_comment_id, created_at ASC, id ASC) WHERE parent_comment_id IS NOT NULL`.
- Debate roots: `(debate_id, created_at DESC, id DESC) WHERE parent_comment_id IS NULL AND status='visible'`.
- Debate replies: `(parent_comment_id, created_at ASC, id ASC) WHERE parent_comment_id IS NOT NULL AND status='visible'`.

The API returns a cursor containing the last row's `created_at` and `id`; root comments are paged separately from replies. The component initially renders two replies per root and fetches five more per “Ver más respuestas”.

### 5. Debate comment reactions

The existing `anime_comment_reactions` cannot be reused: its `comment_id` foreign key targets only `anime_comments(id)`, and its RLS policies/queries are scoped to that table. A polymorphic comment ID would remove referential integrity or require a larger redesign. A separate table preserves strict foreign keys and simple RLS per context.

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

Use one database function invoked by the API for each comment insert. It counts rows by authenticated author in the previous 60 seconds, across roots and replies, and rejects the 11th comment with `RATE_LIMITED`. The function must be `SECURITY INVOKER`, use a fixed `search_path`, acquire `pg_advisory_xact_lock` keyed by `auth.uid()` before counting/inserting, and be executable only by `authenticated` (revoke from `PUBLIC`, `anon`, and other roles). It must verify `auth.uid()` is not null and must not accept a caller-supplied author ID. This serializes concurrent inserts per user without Redis, Vercel KV, or another service. Existing author/time indexes support the count.

## Migration sequence and rollback

Prepare separate migration files in this order; do not execute them without a separate explicit approval for each step:

1. Additive columns (`reply_to_user_id`, `deleted_at`, notification `debate_comment_id`), reaction table with RLS enabled and explicit SELECT/INSERT/DELETE policies, and the supporting indexes. Rollback: drop only the newly added indexes/table/columns, after confirming no code depends on them.
2. Additive notification FK/check and debate soft-delete policy changes, plus the `SECURITY INVOKER` rate-limit function and grants. Rollback: drop the function/grants and newly added constraints/policy; restore prior policy definition if altered.
3. API/UI deployment compatible with both old and new schema; then enable the new paths. Rollback: redeploy prior app code; additive schema may remain safely.
4. Final content checks as `NOT VALID`, after a fresh max-length check; then `VALIDATE CONSTRAINT` separately. Anime 500; debates 1000. Rollback: drop the newly named checks (the previous wider checks remain documented and can be restored).

For each migration, publish the complete SQL and a matching rollback SQL file in the repository before asking for approval. Show the SQL in chat and execute only one approved step at a time against Development. No auth, middleware, storage, or Production changes. Preview runtime verification of schema-dependent APIs requires the approved Development schema to be applied first.
