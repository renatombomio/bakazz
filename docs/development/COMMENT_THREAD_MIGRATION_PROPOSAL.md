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

## Current Preview behavior (branch `feature/comment-thread-unification`)

The current Preview is a code deployment, not proof that schema-dependent features are enabled. The following distinction is intentional:

| Capability | Available before migrations | Requires migration / later implementation |
|---|---|---|
| Public debate comment read and publish | Yes, using the existing debate table | No |
| Visitor sees the sign-in action instead of a composer | Yes, on the debate detail page | No |
| Reply to a root comment | Yes | No |
| Reply to a reply, normalized to the root | API currently normalizes the parent to the root | Stable mention persistence requires `reply_to_user_id` and is gated off in the UI until explicitly enabled |
| Mention of reply target after reload | No | Yes, migration plus API read/write support |
| Two replies initially and progressive “view more” | UI behavior is implemented | No |
| Debate reactions | No | New debate reaction table, RLS policies, API adapter and UI |
| Soft delete with deleted marker | Not enabled in the shared debate UI/API yet | Debate soft-delete policy and endpoint implementation |
| Anime shared-component replacement | No; existing `AnimeComments` remains in place | Only after the parity checklist below passes |
| Transaction-safe 10 comments / 60 seconds | No; current debate endpoint has a temporary count-then-insert guard with a concurrency race | Approved SECURITY INVOKER database function and API integration |
| Cursor pagination by `(created_at, id)` | Not yet implemented; current endpoints are bounded reads | API and UI pagination implementation |

The `allowReplyToReplies` prop on `CommentThread` defaults to `false`. Do not enable it until the relevant migration and API persistence/read path for `reply_to_user_id` have been applied and verified in Development. A reply-to-reply attempt must not be presented as fully supported while the target mention cannot survive reload.

## Parity gate before replacing `AnimeComments`

Do not remove or replace the existing anime comment component until every item below is implemented and verified in Preview against Development:

- [ ] Load root comments and replies without leaking deleted content.
- [ ] Publish root comments and replies; enforce 500 characters in the anime API and database.
- [ ] Show a live character counter and prevent over-limit submission.
- [ ] Reply-to-reply with stable `reply_to_user_id`; render the target mention separately and preserve it after reload.
- [ ] React and remove a reaction in both anime and debate contexts, with ownership and RLS checks.
- [ ] Edit own comments with the same permissions and validation as the existing component, if editing is currently supported by `AnimeComments`; otherwise explicitly document that it is not part of the current contract.
- [ ] Soft-delete own comments; mask content with a localized deleted marker and preserve descendant replies.
- [ ] Enforce 10 comments per user in a rolling 60-second window using the serialized database function, not an application count-then-insert check.
- [ ] Paginate roots and replies using stable `(created_at, id)` cursors; initially show two replies and provide a working “Ver N respuestas más” control.
- [ ] Preserve notification behavior, including deduplication for reply-to-reply notifications and no self-notifications.
- [ ] Verify visitor sign-in flow and authenticated posting in Preview.
- [ ] Run regression tests for the existing anime comment experience before switching the anime page to the shared component.

A checkbox is complete only after the behavior has been exercised against the Development schema and the result recorded. The old anime component remains the fallback until the full gate passes.

## Preview authentication test status

Vercel `READY` confirms that the Preview build deployed; it does not confirm Google OAuth or an authenticated session. Google sign-in was manually tested by the user on the current Preview and reported to complete successfully. This confirms the OAuth entry/return flow at the user-visible level. It does not yet independently confirm authenticated comment reads/writes or the `viewerId` returned by the comments API; those remain the next verification steps.

## CommentThread visual implementation update (2026-12-04)

Implemented in `src/components/community/CommentThread.tsx` on the isolated feature branch:

- Header title is 24px with total loaded comment count.
- Author names render without a leading `@`; reply-target mentions remain distinct.
- Comment body, author and relative-time sizes meet the agreed mobile minimums (15px, 14.5px and 13px).
- Reply action has a 44px minimum touch target.
- Reply composer is fixed to the bottom, uses the safe-area inset and adjusts its bottom offset from `visualViewport` resize/scroll events.
- The selected reply target alone receives the subtle `#131317` background; the surrounding thread is not highlighted.
- Reply groups show two replies initially and reveal five more per action. The “view more” control uses the primary text colour.
- Relative timestamps are used for the first seven days; older comments show a full date.
- Character count is based on Unicode code points (`Array.from(value).length`) on the client and the same code-point count in the debate POST API, matching PostgreSQL `char_length` semantics. The counter appears from 80% of the limit.
- Reactions remain absent until the dedicated debate-reaction table is approved and migrated.
- The sticker tab was intentionally omitted.
- `emoji-picker-element@1.29.1` (Apache-2.0, approximately 12.5 kB min+gzip, zero runtime dependencies) is loaded on demand. Emoji data from `emoji-picker-element-data@1.8.0` is copied into local `public/emoji-data` assets before dev/build; English uses the Emojibase shortcode pack and Spanish uses the CLDR pack. The picker requests only same-origin data files; no third-party CDN request is required.

The Vercel Preview for commit `ff7f8e12fc915e8956ed34a6e0a2ed800a7d6a2f` is `READY`:
https://bakazz-1xovu4x5q-rene-webs1.vercel.app

Build logs confirm the emoji datasets were copied to local public assets and Astro completed the server build. The mobile interaction checks (390px screenshots for list, reply target, four-line composer, open emoji picker, and open keyboard) are still pending manual/browser verification. Do not mark the visual work fully verified until those five states have been captured from the real Preview. No SQL, Supabase, authentication, middleware, or Production changes were made for this UI update.

## Second visual review corrections (2026-12-04)

Applied after review of the real Preview:

- Enabled reply actions on reply rows by default and explicitly enabled `allowReplyToReplies` on the debate page. The reply composer therefore opens when the user chooses an existing reply as the target.
- Debate POST already normalizes a reply-to-reply target to the root `parent_comment_id`, while checking that the selected target belongs to the same debate and is visible.
- `reply_to_user_id` is **not yet persisted or returned by the API** because the additive schema migration has not been applied. The UI can select the reply author and show the “Replying to” composer, but the durable mention after reload and notification fan-out must wait for the separately approved migration and corresponding API changes. Do not describe this persistence as complete.
- Reply action touch target remains 44px; its negative left margin offsets its horizontal padding so the label aligns with the comment text.
- Reply avatars now begin at the parent's text column; the vertical connector is offset to the horizontal center of the root avatar and extends for the full reply group.
- The emoji trigger is now inside the composer field at the right edge.
- Empty send controls are disabled and use a neutral dark surface; the pink fill is reserved for enabled send actions.
- Added local component width constraints and horizontal overflow clipping as a defensive layout measure.

The Vercel Preview for commit `b41083c553bb077735a17b983efc8d81158d1080` is building / awaiting final status. Browser-level 390px verification, the exact `document.documentElement.scrollWidth <= window.innerWidth` assertion, and requested screenshots remain outstanding; do not mark them passed without a real browser session and authenticated test state.
