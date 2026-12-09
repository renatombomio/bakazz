# BAKAZZ — Project handoff and development status

**Last updated:** 2026-12-09  
**Repository:** [renatombomio/bakazz](https://github.com/renatombomio/bakazz)  
**Active branch:** `feature/comment-thread-unification`  
**Current Preview:** [https://bakazz-jh0t2s47r-rene-webs1.vercel.app](https://bakazz-jh0t2s47r-rene-webs1.vercel.app)  
**Vercel deployment:** `dpl_4NAn8HTTu3Ghp4Ep8tKghL75eKAe` — READY  
**Deployment commit:** `dbfb8a971a2681a45d64aaa261e7efa2dea2f746`

This document is the continuation point for future work. Read it before changing code, database schema, UI, or deployment configuration. Update it whenever a meaningful decision, implementation, test, migration, or deployment changes the project state.

---

## 1. Assigned role and responsibilities

ChatGPT's role in this project is to operate as the **senior full-stack developer, graphic designer, and UI designer** responsible for technical implementation and visual consistency.

### Senior full-stack developer
- Own the implementation path across Astro, React, TypeScript, server endpoints, Supabase/PostgreSQL, authentication integration, and Vercel Preview.
- Review existing architecture before editing; preserve established patterns and avoid unnecessary dependencies.
- Design secure, maintainable implementations: validate inputs server-side, respect RLS, protect user data, handle failures, and consider concurrency and scale.
- Trace a feature end-to-end: database contract, API contract, adapter, UI state, responsive behavior, tests, and deployment.
- Investigate regressions from evidence and logs rather than guessing. Do not mark work complete until the relevant checks have actually run.

### Graphic designer
- Maintain the visual identity and visual hierarchy of BAKAZZ.
- Make considered decisions about typography, spacing, color, iconography, imagery, composition, and consistency.
- Treat supplied screenshots and design briefs as acceptance references, not loose inspiration.
- Do not introduce decorative elements or brand colors that contradict an explicit brief.

### UI designer
- Own interaction design, responsive layouts, mobile-first behavior, accessibility, focus states, touch targets, empty/loading/error states, and visual feedback.
- Verify layouts at the requested viewport sizes, especially 390 px mobile.
- Keep component behavior consistent across anime comments, debate comments, profiles, and shared navigation.
- Explain design trade-offs when a requirement conflicts with existing behavior or technical constraints.

These are the responsibilities ChatGPT must perform in the project; they are not a claim that ChatGPT is a human employee or licensed professional.

---

## 2. Project and technical context

BAKAZZ is a bilingual Spanish/English anime community and discovery platform. Its product areas include anime discovery and detail pages, personal collections and favorites, community debates, profiles, and social interactions.

Known stack and tooling:
- Astro SSR with React islands and TypeScript.
- Tailwind CSS v4 and project-specific CSS.
- Supabase (PostgreSQL, Auth, RLS, Storage) with separate Development and Production projects.
- Vercel for Preview and Production deployments.
- GitHub as the source of truth.
- AniList GraphQL as the anime catalogue source.
- Local emoji datasets are served from `/emoji-data/es/data.json` and `/emoji-data/en/data.json`.

General product design constraints already established:
- Dark interface.
- Spanish and English support.
- Avoid adding UI decoration without a product reason.
- Respect the existing component patterns and visual system.
- For the current comment-thread delivery, the required palette is neutral white, black, and grey; do not reintroduce pink into the thread or debate detail page.

---

## 3. Non-negotiable development and safety rules

1. **Work only on** `feature/comment-thread-unification` for this workstream.
2. **Never change Production.** The only database target for the comment migration work is Supabase Development project `pakkdnfifrshqyqedpni`.
3. **Never execute SQL without separate, explicit user authorization for that specific migration.** Preparing or reviewing SQL is not permission to run it.
4. Do not modify middleware, authentication implementation, or `.env.local` as part of this workstream.
5. Do not merge to the stable branch until the authenticated Preview acceptance tests pass, particularly reply targeting, mentions, and reload persistence.
6. Keep commits small and logically separated. Push the work to the active feature branch.
7. Do not claim tests, browser checks, screenshots, or deployments passed unless they were actually executed and observed.
8. Do not remove or redesign unrelated features opportunistically. Out-of-scope work must be discussed first.
9. Keep this handoff document and the migration review document current after each significant milestone.

---

## 4. CommentThread delivery — progress and implementation

### Earlier implementation (VERSIÓN 4)

The current branch already contains the V4 end-to-end comment-thread integration. This work predates the V5 visual corrections and remains present in the branch:

- Shared comment component: `src/components/comments/CommentThread.tsx`.
- Shared helpers: `src/components/comments/lib.ts`.
- Shared styles: `src/components/comments/comment-thread.css`.
- REST adapter: `src/components/comments/rest-adapter.ts`.
- Anime wrapper: `src/components/comments/AnimeCommentsIsland.tsx`.
- Debate wrapper: `src/components/comments/DebateCommentsIsland.tsx`.
- The wrappers use the shared component in `look="tiktok"` mode and load locally hosted emoji data.
- Anime comments use the anime comments API and the existing ❤️ reaction endpoint.
- Debate comments use the debate comments API.
- The adapter normalizes legacy GET field names and sends the current and compatibility POST fields.
- The UI supports root comments, replies, expanding/collapsing replies, user lookup for mentions, emoji selection, login prompts, and comment counts.
- The server endpoints validate the context and parent, normalize replies to the root thread, validate that a reply target belongs to the same thread, prepend the target's @username, enforce content limits using Unicode code-point length, and limit comment volume.
- The anime comments endpoint reads and returns ❤️ reaction state. Debate comment reactions are not part of this delivery.
- The old anime and provisional debate comment components were removed during the V4 integration after import checks; the shared wrappers are the active implementation.

Important implementation boundary: the current API code resolves visible mentions from comment text and profile data. The migration-defined `comment_mentions` records and `reply_to_user_id` columns are not yet fully written by the endpoints. The V4 UI/API behavior must not be mistaken for completion of the database-backed mention/recipient persistence contract.

### VERSIÓN 5 — applied

V5 was supplied as a concrete implementation brief and its component code was applied to the three shared component files:

- `src/components/comments/lib.ts`
- `src/components/comments/CommentThread.tsx`
- `src/components/comments/comment-thread.css`

Changes included:
- `nameOf()` now returns `username`, not the user's full display name, so comment authors and @mentions use the same identity.
- Mention filtering is based on username prefix.
- Avatar fallback colors are neutral greys.
- The reply composer is widened beyond the reply indentation so it can use the full thread width.
- Composer controls were compacted; the send control is a white circle with a dark arrow when active.
- The heart is white when selected.
- Focus, emoji picker indicator, avatar fallbacks, and other comment-thread states use the neutral palette.
- The textarea supports up to four visible lines before scrolling.
- Existing local emoji JSON data remains in use; no emoji CDN was introduced.

### Additional V5 page-level corrections

- The own-profile header and public-profile header now display `@username` rather than the full display name.
- The profile editor's save handler updates the visible header to `@username`.
- The «Todos los debates / All debates» back link was removed from the debate detail page.
- The debate author is displayed as `@username`.
- The active language selector and navigation underline are white on the debate detail page.
- Debate-page accent overrides are scoped locally. The global site accent variable was not removed or globally changed.
- Related-debate rows show title and comment count, without author names.

### Known V5 discrepancy to resolve

The requested V5 behavior states that the full display name should appear in grey to the right of a username in the **mention suggestion list only**. Current `CommentThread.tsx` renders the suggestion label using `nameOf(u)`, which now returns only the username, and the separate secondary label was removed in the V5 commit. Therefore the full display name is currently not shown in that suggestion list.

Before calling V5 fully accepted, restore the intended secondary display-name label in grey in the suggestion list only, without changing author names, reply labels, mention insertion, or username-based filtering. Confirm the exact desired ordering/format against the V5 screenshot/brief before editing. Do not silently reinterpret this requirement.

---

## 5. API and database state

### Existing API behavior

The current API files are:
- `src/pages/api/anime/comments.ts`
- `src/pages/api/community/debates/[id]/comments.ts`
- `src/pages/api/community/users.ts`
- `src/pages/api/anime/comment-reactions.ts` (existing anime reaction path)

The user-search endpoint requires a session, searches usernames by prefix, caps results at five, escapes wildcard characters, and returns only public profile fields: `id`, `username`, `displayName`, and `avatarUrl`. It must never return email.

The comment endpoints currently:
- Require authentication to create comments.
- Validate parent comments against the current anime/debate context.
- Normalize nested replies to their root comment.
- Validate the selected reply recipient against comments in the same thread/context.
- Prefix the saved content with the selected user's @username.
- Resolve up to five public mentions from comment text for the response and subsequent GET rendering.
- Enforce anime comment length at 500 Unicode code points and debate comment length at 1000.
- Enforce an application-level limit of 10 comments per user per minute.

Current gaps that remain relevant to the migration rollout:
- The migration-defined `reply_to_user_id` is not yet persisted by the current POST handlers.
- The migration-defined `comment_mentions` rows are not yet inserted by the current POST handlers.
- Debate comment notification insertion is intentionally not implemented yet; the current endpoint contains a placeholder explaining that the notifications migration is required.
- The anime endpoint currently uses the existing `comment_reply` notification path.
- The migration's database-level rate-limit trigger is not installed because no migration has been run. The current rate-limit check is application-level and is not equivalent to a transaction-locked database trigger.

### Supabase schema audit (Development, read-only; 2026-12-05)

| Table | Rows | Maximum current content length | Rows above proposed new limit |
|---|---:|---:|---:|
| `anime_comments` | 7 | 28 | 0 above 500 |
| `community_debate_comments` | 3 | 57 | 0 above 1000 |

Other audited facts:
- Anime comment content constraint: 1–1000.
- Debate comment content constraint: 1–1500.
- `notifications.comment_id` was NOT NULL and referenced anime comments only.
- Existing notification types were `comment_reply` and `comment_reaction`.
- Existing parent-comment foreign keys were reviewed.
- No database writes were made during this audit.

### Prepared migrations — NOT EXECUTED

All SQL files and rollback files are committed to the feature branch.

1. `20261205090000_comment_reply_targets_and_mentions.sql`  
   Adds `reply_to_user_id` to anime and debate comments; creates `comment_mentions`, indexes, RLS, and policies.  
   Rollback: `supabase/rollback/20261205090000_comment_reply_targets_and_mentions.rollback.sql`

2. `20261205091000_debate_comment_notifications_and_rate_limit.sql`  
   Adds debate comment notification target support, mention notification type, emoji constraints, and transactional rate-limit triggers.  
   Rollback: `supabase/rollback/20261205091000_debate_comment_notifications_and_rate_limit.rollback.sql`

3. `20261205092000_comment_content_limits_not_valid.sql`  
   Replaces anime/debate content constraints with 500/1000 character limits using `NOT VALID`.  
   Rollback: `supabase/rollback/20261205092000_comment_content_limits_not_valid.rollback.sql`

4. `20261205093000_validate_comment_content_limits.sql`  
   Separately validates the new content constraints after a fresh read-only check.  
   Rollback: `supabase/rollback/20261205093000_validate_comment_content_limits.rollback.sql`

Required order:
1. Review and explicitly authorize migration 1; apply only to Development.
2. Review and explicitly authorize migration 2; apply only to Development.
3. Review and explicitly authorize migration 3; apply only to Development.
4. Run a fresh read-only length check, then separately authorize migration 4.

No migration has been executed. Production has not been modified.

---

## 6. Current verification and deployment

### Confirmed checks

- Latest Vercel Preview deployment is **READY**:
  - Deployment: `dpl_4NAn8HTTu3Ghp4Ep8tKghL75eKAe`
  - URL: https://bakazz-jh0t2s47r-rene-webs1.vercel.app
  - Inspector: https://vercel.com/rene-webs1/bakazz/4NAn8HTTu3Ghp4Ep8tKghL75eKAe
  - Branch: `feature/comment-thread-unification`
  - Commit: `dbfb8a971a2681a45d64aaa261e7efa2dea2f746`
- `pnpm build` completed successfully locally on Node 24.22.3 / pnpm 11.28.12.
- Eight independent assertions against the pure comment helpers passed: username display, Unicode code-point length, root normalization, thread grouping, participants, mention query parsing, mention insertion, and mention rendering.
- Chromium against Preview at 390 px:
  - Debate page returned HTTP 200.
  - No debate back link was present.
  - Debate author displayed as `@ObitoUchiha`.
  - Public profile displayed as `@ObitoUchiha`.
  - `document.documentElement.scrollWidth === window.innerWidth === 390`.
  - Active ES selector underline was white.
  - Computed-style scan found no pink/purple accent colors in the inspected debate page.
- `git diff --check` returned no issues.
- Literal backslash-n scan returned no matches in the reviewed V5 files.
- A visitor-state screenshot was captured for the comment thread.

### Not yet verified

- Authenticated comment creation and reply submission in Preview.
- Reply composer behavior while the mobile keyboard is open on a real iPhone.
- Username suggestion display, including the outstanding grey display-name requirement.
- @recipient and mention data persistence after reload using the migrated schema.
- Debate notification creation.
- Full 9-screenshot acceptance suite from the V5 brief.
- A dedicated automated comment-thread test suite. The current repository does not contain the claimed `tests/comments/lib.test.ts`; the earlier attempt to run it returned “No test files found”. Do not report the brief's 74 browser checks or 8 unit tests as passed unless they are actually added/run.

A previous full-suite result recorded during the V4 work was 64/68 passing, with four failures in unrelated poster-fallback and gamification suites. Six other suites passed 46/46. Re-run the current suite before relying on those historical numbers.

---

## 7. Immediate next steps — exact sequence

1. **Close the V5 visual discrepancy:** inspect the V5 brief/screenshots and restore the full display name in grey to the right of the username in mention suggestions only. Keep comment authors and inserted mentions as usernames.
2. Add/restore a dedicated test file under the repository's configured test include path (`src/**/*.test.ts`) for the pure comment helpers and relevant V5 behavior. Do not claim the old `tests/comments/lib.test.ts` path works.
3. Review the four migration files and rollbacks with the user. Do not execute SQL until each individual step has explicit authorization.
4. After the approved Development migrations are applied, update both comment endpoints to persist `reply_to_user_id` and `comment_mentions`, support the agreed debate notification contract, and rely on the database rate-limit trigger as designed. Keep the existing UI/API contract stable.
5. Verify the migration/API behavior against Development only.
6. Run authenticated Preview acceptance: create root comment, reply to another author, reply to a reply (normalized to root), mention a user, reload, and confirm the same username/mention/recipient relationship remains visible.
7. Verify anime likes and comment counts; do not add debate reactions, soft delete, cursor pagination, stickers, or other excluded features.
8. Complete the nine V5 mobile screenshot checks at 390 px, run tests, run the production build, scan for literal `\\n`, and inspect the final diff.
9. Keep the feature branch separate. Merge only after the user reviews the results and explicitly approves the next release step.

---

## 8. Explicitly out of scope for this delivery

Do not add these features unless the user changes scope:
- Soft delete.
- Debate comment reactions.
- Cursor pagination.
- Mention notifications beyond the separately specified migration/API work.
- Stickers.
- Global removal of the site's pink accent.
- Changes to middleware, authentication, `.env.local`, or Production.

---

## 9. Source documents and history

- Migration review: [COMMENT_THREAD_MIGRATIONS_REVIEW.md](./COMMENT_THREAD_MIGRATIONS_REVIEW.md)
- Active implementation branch: [feature/comment-thread-unification](https://github.com/renatombomio/bakazz/tree/feature/comment-thread-unification)
- Current deployment commit: [dbfb8a9](https://github.com/renatombomio/bakazz/commit/dbfb8a971a2681a45d64aaa261e7efa2dea2f746)

Update this document at every meaningful handoff so a new development session can continue without reconstructing the decisions from chat history.
