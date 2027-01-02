# BAKAZZ — handoff, development rules and incident log

 > Last reviewed: 2026-12-25  
> Repository: `renatombomio/bakazz`  
> Active working branch: `bakazz`

This document is the mandatory starting point for any new ChatGPT/Codex/developer session. Read it before investigating, editing code, changing configuration or asking the project owner to repeat context. Update it whenever a significant implementation, decision, incident or operational constraint changes.

## 1. Start every new session here

1. Read this file completely.
2. Read the root `AGENTS.md` and `README.md`.
3. Inspect the current branch and latest commit. Do not assume this document is newer than the code.
4. Inspect the relevant implementation and existing tests before proposing a change.
5. Read the relevant documents under `docs/security/` and `docs/development/` before touching authentication, middleware, Supabase, deployment or environment configuration.
6. Confirm the current Vercel deployment and branch before testing. A deployment marked READY is not proof that every route works.
7. Continue from the current repository state. Do not repeat investigations or reimplement completed work without first checking commit history and source.

If a new conversation cannot access the repository, say so explicitly and request repository access or the relevant files. Do not invent repository state from memory.

## 2. Non-negotiable operating rules

### Git and scope
- Work only on `bakazz`. It is the single active development branch.
- Do not create, rename, switch or delete branches unless the owner explicitly authorizes it.
- Do not commit to `main` or deploy to Production.
- Keep changes scoped and reviewable. Prefer one commit per screen, feature or logically independent fix.
- Before writing, inspect the latest branch head and the exact file contents/SHA. After writing, verify the commit and reread the changed file.
- Never overwrite a newer change with stale content. If the branch head changed, refresh and reconcile first.

### Supabase and data
- Development/Preview Supabase only: project ref `pakkdnfifrshqyqedpni`, URL `https://pakkdnfifrshqyqedpni.supabase.co`.
- Never connect a development test to Supabase Production.
- Never run destructive SQL, truncate/drop tables, reset projects, delete users or alter production data.
- The owner's personal collection (“Colección de Ren”) is untouchable.
- Do not assume database schemas or policies. Inspect migrations and the actual Development schema before making a database change.
- Review every migration before applying it. Do not execute SQL merely because it exists in the repository.
- Do not copy production data into Development.

### Secrets and environment
- Never read, print, request, commit or modify `.env.local` unless the owner explicitly asks.
- Never place secret keys, OAuth secrets, service-role keys, tokens, passwords or private credentials in source, documentation, issues, logs or commits.
- Use placeholders and variable names in documentation, never real values.
- Do not change Vercel environment variables, OAuth provider settings, Supabase Auth URLs or DNS without explicit authorization.
- Keep Preview and Production environment scopes separate. Preview must point to the Development Supabase project.

### Production safety
- Production domain: `www.bakazz.com` (also `bakazz.com`).
- `MAINTENANCE_MODE = true` in `src/middleware.ts` is intentional. It keeps the production host in maintenance while Preview is used for testing.
- Do not disable maintenance, promote a Preview deployment, deploy to Production or change the production domain without explicit approval.
- Do not infer that Production is ready because Preview works.

## 3. Current project snapshot

### Product
BAKAZZ is a bilingual (Spanish/English), mobile-first anime community. Public discovery pages should be accessible before sign-in. Personal areas and authenticated actions require an authenticated user. The public brand/domain is BAKAZZ / `www.bakazz.com`; remove obsolete Renanime naming from new user-facing copy unless discussing project history.

### Technology
- Astro 7, SSR, Vercel adapter
- React 19 islands and TypeScript
- Tailwind CSS v4
- Supabase Auth, PostgreSQL and `@supabase/ssr`
- AniList and Jikan data integrations
- pnpm; Vitest

Use the scripts actually present in `package.json`: `pnpm dev`, `pnpm build`, `pnpm preview`, `pnpm test`. Node requirement is `>=22.12.0`. Do not assume a script exists; inspect `package.json`.

### Environments
- Supabase Development ref: `pakkdnfifrshqyqedpni`.
- Supabase Production ref documented in the existing environment guide: `zgjetpoamiewygqlhheo`. Treat as production-only and do not access for development work.
- Vercel project: `bakazz`.
- Vercel project ID: `prj_h4IbcZbhJZCaPD5mt6NDcewj6vA9`.
- Vercel team ID: `team_epMLh0EjGposf2Zgagf7UMrB`.
- Production domain remains in maintenance. Preview deployment URLs are for testing only.

The authoritative variable names and environment separation are documented in [supabase-environments.md](./supabase-environments.md). Never add actual secret values to this repository.

## 4. Authentication and routing behavior

The current middleware in `src/middleware.ts` establishes these intended rules:

- Production maintenance applies only to `bakazz.com` and `www.bakazz.com`; Preview deployment URLs and localhost remain available for development.
- Public pages include the home page, search/browse pages, genres, Ren collection, community/debates reading, anime detail pages, public debate detail pages and public user profiles.
- Login, registration and auth callback routes are public.
- Personal/private routes redirect unauthenticated visitors to the localized login page and preserve the requested destination in the `next` parameter.
- Opening the debate composer is an authenticated action even though reading debates is public.
- After authentication, users without a valid nickname are sent through profile completion before reaching their requested destination.
- The middleware uses Supabase SSR cookies and obtains the authenticated user with `auth.getUser()`; do not replace this with an unverified client-side session check.
- Redirect destinations must remain local relative paths. Preserve the existing open-redirect protections.

Important: these rules describe the current middleware implementation. For any specific page, verify its route path, middleware behavior and page/API authorization together. A public page must not expose private user data or make private mutations available anonymously.

### Destination preservation changes (2026-11-24)
The following commits implemented the public/private route split and preservation of the intended destination through authentication:

- `171a80166285f950b70a3133ff23cc2b537a672b` — make public pages accessible before sign-in.
- `5abd7927645c8a571cfbdedd90bb2b1f078f41f8` — preserve destination after auth.
- `a0acd4959a933ff60ad41bfcc6072654cdaf299d` — preserve destination through Google OAuth.
- `ae5d617e5a9113729754875571bd790d4005f8a6` — preserve destination through email confirmation.
- `22dcb077cf99e547c9c4e7c268d037a6b798e316` — pass destination into registration request.

These commits are on the current feature branch history. Do not redo this work without first reproducing a failure and identifying the missing behavior.

## 5. Incident report — Preview HTTP 500 (2026-11-24)

### Symptom
The branch Preview alias returned HTTP 500 on the home page and login page, while an earlier deployment from commit `22dcb077` returned HTTP 200 for the tested public routes.

### Root cause found
A malformed `src/middleware.ts` had literal backslash + n character sequences (`\\n`) embedded in the source instead of actual line breaks. The malformed source was introduced/retained in the changes around commits `058ae8ed` and `5764194`. This corrupted the middleware source and caused the newer Preview deployment to fail.

Do not misdiagnose this incident as an environment-variable or Supabase outage: the concrete source defect was found in the middleware file. Vercel runtime logs for the older failing deployment were no longer available because the Hobby log retention window had elapsed, so no exact runtime stack trace was established.

### Fix applied
Commit:
- `2866b4c91e99a374c0ff7e1393ab895efbb98dd8`
- Message: `fix(middleware): replace escaped newline literals`

The fix replaced the three literal escaped-newline sequences with actual newline characters in `src/middleware.ts`. A post-change content check found zero remaining literal `\\n` sequences in that file. No other source file was changed for this fix.

The owner subsequently confirmed that the Preview site works. This incident is considered resolved based on that confirmation. The fix did not change Supabase, `.env.local`, Production settings or the production maintenance flag.

### Deployment references from the incident
- Vercel deployment ID: `dpl_FRS3hG39KnnQ3r5kq1oogj2i2LGq`
- Deployment URL: `https://bakazz-7jawe9kx8-rene-webs1.vercel.app`
- Branch: `feature/renanime-2.0-workspace`
- Commit: `2866b4c91e99a374c0ff7e1393ab895efbb98dd8`

The branch alias used during the incident was `https://bakazz-git-feature-renanime-20-workspace-rene-webs1.vercel.app`. Deployment URLs can change; always retrieve the current deployment from Vercel rather than assuming an old URL is current.

## 6. Mandatory incident investigation procedure

When the owner reports an error, do not apply speculative fixes or stop after finding the first plausible issue.

1. **Capture the failure.** Record exact URL, route, action, browser/network status, response body, timestamp and environment. Ask only for genuinely missing details.
2. **Identify the deployment.** Confirm Preview vs Production, branch, commit SHA, deployment ID and READY/FAILED state in Vercel.
3. **Compare working and failing states.** Compare the failing commit with the last known working commit. Inspect changed files and relevant commit diffs before editing.
4. **Inspect the complete execution path.** Check middleware, page/endpoint, shared libraries, Supabase client, cookies/session, environment variable *names and scope* (never secret values), external API dependencies and database policies as relevant.
5. **Check logs promptly.** Vercel runtime/build logs may have short retention. Capture relevant logs while available. If logs are unavailable, state that limitation; do not invent a stack trace.
6. **Establish root cause.** Separate confirmed evidence from hypotheses. Do not call a missing environment variable the cause until verified. Do not treat a deployment's READY state as proof that the route works.
7. **Make the smallest safe fix.** Preserve unrelated changes and project rules. Avoid broad rewrites, mass replacements, schema changes or dependency upgrades unless proven necessary.
8. **Run checks.** Execute relevant tests and build when an actual environment is available. Inspect the final diff and search for malformed source artifacts (including literal escaped newlines) when relevant.
9. **Verify the deployed behavior.** Wait for the new Preview deployment to reach READY, then request the exact affected URL and key neighboring routes. Check HTTP status and response content. Test the user flow, not just the homepage, where possible.
10. **Report honestly.** State what was changed, commit SHA, tests actually run, URLs/statuses checked, what remains unverified and whether Production was untouched.
11. **Document the result.** Add the incident, root cause, fix, verification and any follow-up to this document. Update the README/architecture docs if behavior changed.

Never say “fixed”, “tested”, “deployed successfully” or “verified” unless the corresponding action was actually completed and evidence is available.

## 7. Minimum regression checklist

For routing/auth changes, test the relevant cases in Preview:

| Case | Expected behavior |
|---|---|
| `/` while signed out | Public home page loads |
| `/login/` while signed out | Login page loads |
| `/register/` while signed out | Registration page loads |
| Public search/community/debate reading | Loads without sign-in |
| Public anime detail and public profile | Loads without sign-in; no private data leakage |
| Private profile/library route while signed out | Redirects to localized login with `next` |
| Return after email confirmation | Goes to the requested safe local destination |
| Return after Google OAuth | Goes to the requested safe local destination |
| Missing nickname after authentication | Profile completion, then requested destination |
| Debate composer while signed out | Authentication required |
| Production host | Maintenance remains active until explicit approval |

Also run:
```bash
pnpm install --frozen-lockfile
pnpm test
pnpm build
```
Only report commands as passed if they were actually run. If local execution is unavailable, say so and rely on available Preview/CI evidence without pretending it is equivalent.

## 8. Known follow-ups / verification boundaries

- Google OAuth initiation and Supabase sign-in events were observed in the Supabase logs during the previous investigation. That alone did not prove the final browser redirect landed on the correct Preview URL. Re-test the full browser flow before declaring OAuth end-to-end verified.
- Email confirmation destination preservation was implemented in code; re-test with a fresh registration/confirmation flow when auth is next changed.
- The previous security review of Development reported items requiring separate review: SECURITY DEFINER functions callable by anon/authenticated roles, leaked-password protection disabled, missing policies on the moderation-actions table, and performance/index warnings. These findings were not changed as part of the Preview 500 fix. Review function bodies and intended access before changing grants or RLS.
- Do not assume old README/security migration status is current. The checked-in code and latest branch commits are the source of truth; update docs when they diverge.
- A source review during this documentation update noticed a reference to `isPreview` in the middleware's Supabase-error catch branch. Before modifying that branch, verify whether it is declared/imported in the actual build context and add a targeted test. Do not silently assume the exceptional auth-error path is covered just because normal page loads work.

## 9. Documentation maintenance

Whenever a session changes behavior, update the appropriate document in the same task:
- Routing/auth/middleware: this file and relevant `docs/security/` contract.
- Supabase variables/environments/schema: `supabase-environments.md` and migration documentation.
- Product/UX decisions: `docs/product/` or the master roadmap.
- Incidents: section 5 and follow-up list in this file.
- Repository-wide rules: `AGENTS.md`.

Keep dates, branch names, deployment references and status labels accurate. Remove obsolete statements rather than appending contradictory instructions.


## Anime data platform work

Before changing anime data fetching, detail pages, search, characters, profiles, provider integrations or caching, read [ANIME_DATA_PLATFORM_PLAN.md](./ANIME_DATA_PLATFORM_PLAN.md). It records the audited provider call sites, current Development schema facts, target BAKAZZ-owned catalogue/API design, controlled ingestion policy, cache rules, security blocker and implementation phases. The proposal is not implemented yet; do not assume the catalogue table or internal detail API already exists.


## Scale and capacity planning

The current proposal for the anime request cache, internal APIs, AniList gateway, CDN, rate limiting, localized errors, abuse prevention, Postgres/serverless capacity, observability, load testing and hosting-plan selection is documented in [ANIME_DATA_PLATFORM_PLAN.md](./ANIME_DATA_PLATFORM_PLAN.md), sections 14 onward. This remains proposal-only: no migrations, Supabase changes, plan upgrades, environment changes or Production actions are authorized. Before implementation, reverify Preview routes and complete the Google OAuth end-to-end flow, and obtain AniList's written clarification on caching and competing-service restrictions.

## 10. Incident — weekly popular episodes stale data / cron schedule (2026-11-30)

### Evidence reviewed
- The homepage is explicitly SSR (`export const prerender = false`) and Astro uses `output: "server"` with the Vercel adapter. The page HTML is dynamically rendered; there is no evidence of a static build artifact serving the episode list.
- `/api/weekly-popular-episodes` returns `Cache-Control: no-store`. The persistent cache in `src/lib/server/persistent-cache.ts` uses Supabase RPCs `anime_search_cache_get`, `anime_search_cache_put`, `anime_search_cache_claim` and `anime_search_cache_release`. Cache keys hash namespace plus dimensions; weekly dimensions are `{ week, lang }`. TTL is 24 hours.
- Preview logs on 2026-11-29 at 23:19 UTC recorded `AniList returned an invalid airing schedule response`; the homepage logged HTTP 502. The parser response-shape regression was corrected by commit `3ec00d31`.
- Preview cron calls at 23:32–23:35 UTC logged `CRON_SECRET is not configured`. These logs describe Preview only and do not prove Production cron is misconfigured.
- An intervening commit changed the weekly prewarm schedule to daily (`15 0 * * *`) despite its weekly purpose. This task restores Monday 00:15 UTC (`15 0 * * 1`).
- Vercel Hobby runtime-log retention did not permit a seven-day historical query; earlier weekly runs cannot be reconstructed from available logs.

### Changes
- Homepage passes the complete weekly API payload to the section so the actual returned `window` is displayed.
- Remove the section eyebrow, decorative dot, and provider-branded subtitle. Display the actual returned date window as localized normal text.
- Restore weekly cron cadence. The API's request-time week-key refresh remains the fallback when a week's cache is absent; the cron only prewarms.
- No auth, middleware, database schema/data, `.env.local`, Vercel environment variable or Production setting was changed.

### Verification boundary
- Preview at the pre-change commit `856013961d3b4bb3f9eacc2d142a53dc4bbbe902` returned HTTP 200 for the homepage and both language API endpoints. Its weekly endpoint returned week `2026-W48` and `Cache-Control: no-store`.
- The new Preview deployment must be inspected after these commits; no claim of rendered UI verification or test/build execution is made here.
- AniList's written policy clarification for persistent cache retention remains a separate prerequisite in `ANIME_DATA_PLATFORM_PLAN.md`; this change does not expand cache retention.


## 11. Verification results — weekly episodes (2026-11-30)

- Preview deployment `dpl_91BUbb8ghSRy29HVAhLYrBbHKVyT` for commit `06b28609897afb5a8b5916f74bc5324f0238f61b` reached READY.
- Rendered homepage returned HTTP 200, `Cache-Control: public, max-age=0, must-revalidate`, and `x-vercel-cache: MISS`. The HTML rendered the localized heading and returned source window (23–29 November), with no weekly eyebrow/dot or provider subtitle.
- Spanish and English weekly API routes returned HTTP 200; both response headers included `Cache-Control: no-store`. Response week was `2026-W48`; API cache marker was `x-bakazz-cache: HIT` on verification.
- `pnpm install --frozen-lockfile` completed. `pnpm build` passed (Astro server build complete).
- Focused `pnpm exec vitest run src/lib/server/weekly-episodes.test.ts` passed: 3/3 tests.
- Full `pnpm test` is not green on this branch: 4 failures across 2 unrelated suites. `src/lib/api/poster-fallback.test.ts` has one existing movie/series candidate assertion failure; `src/lib/gamification/ranks.test.ts` has three threshold expectations failing at 199, 200 and 499 anime. Other 52 tests passed. These unrelated modules were not changed in this task.
- Production deployment was not modified or promoted.

## 12. Weekly popular episodes — last complete week implementation (2026-11-30)

### Decision and behavior
- The displayed selection is for the last fully completed UTC week: Monday 00:00 UTC inclusive through the following Monday 00:00 UTC exclusive. The visible end date is therefore Sunday 23:59:59.999 UTC.
- Cache dimensions remain `{ week, lang }`, where `week` is the ISO week key of the completed window, not the current calendar week.
- Cache retention is controlled by `WEEKLY_EPISODES_CACHE_TTL_SECONDS` in `src/lib/server/weekly-episodes.ts`, defaulting to seven days. This is an owner-directed implementation setting, not a representation that AniList has granted written permission. Provider clarification remains pending.
- The cron prewarms both locales at Monday 00:00 UTC. Public page/API requests only read the frozen cache; they do not wait for AniList pagination. If the requested completed week is missing, the API serves the last cached completed week with its own actual date range and marks the response stale. If no usable cache exists, it returns HTTP 503 and does not mislabel data as current.
- Ranking: deduplicate to the last aired episode per anime, exclude adult entries, choose 40 candidates by popularity, sum daily `MediaTrend.trending` values over the same completed seven-day window, then sort by trend sum descending and popularity descending. Candidates with no trend history score zero; partial history is summed as returned.
- Airing and trend pagination use 50 rows/page and a maximum of 10 pages. If `hasNextPage` remains true at the cap, generation fails rather than storing a partial ranking.
- Generated cache records include `week`, `generatedAt`, `criterion`, diagnostic counts and the selected episodes.

### Live-data verification
- A controlled one-off run in a Vercel sandbox used the new service and real provider responses through the existing AniList gateway, with a fixed generation time of 2026-11-30 01:00 UTC.
- Completed window: `2026-W48`, 2026-11-23 00:00 UTC through 2026-11-30 00:00 UTC.
- Calendar returned 139 airing-schedule entries across 3 pages. The loop completed before the 10-page cap; therefore the previous 3-page cap did not truncate this particular completed week. `sort: TIME` was not itself the truncation cause for this window. The sparse W49 result was caused by querying the in-progress week with `notYetAired: false`, so only episodes already aired early Monday were eligible.
- Trend history returned 280 rows across 6 pages for the 40 candidates.
- Ranked output, with no duplicate anime IDs:
  1. Tempal: Item no Chikara — episode 10 (trend sum 36,264)
  2. Kusuriya no Hitorigoto 3rd Season — episode 9 (26,588)
  3. Fool Night — episode 12 (26,018)
  4. Black Clover 2nd Season — episode 9 (25,448)
  5. Tsuihou Sareta Cheat Fuyo Majutsushi wa Kimama na Second Life wo Ouka Suru... — episode 8 (19,988)
- Kusuriya is included; Hotaru no Yomeiri is not in the top five. The candidate pool is popularity-limited to 40, so absence from the top five does not prove it was absent from the full calendar.
- The live generation test ran in an isolated sandbox without Preview environment credentials; the gateway therefore used its local concurrency fallback for this one-off test. Production/Preview environment settings and Supabase were not changed.

### Automated verification
- Focused weekly tests: 14/14 passed.
- `pnpm build`: passed.
- Full `pnpm test`: 63 passed, 4 failed in unrelated existing suites (`poster-fallback.test.ts`: one movie/series candidate assertion; `ranks.test.ts`: three rank-threshold expectations). No unrelated modules were changed.
- Preview cron execution could not be verified because the Preview environment does not have its cron authorization variable configured. The scheduled cron remains Production-only under Vercel's deployment behavior; no Production deployment or promotion was performed.

 
### Follow-up verification — cache versioning and Preview (2026-11-30)
- The first Preview request after the completed-week implementation initially returned an older W48 popularity-ranked payload because the existing persistent-cache key used only namespace/week/language. The new trend-ranking implementation now includes criterion version `weekly-media-trend-sum-v1` in cache dimensions, so records from the old ranking algorithm cannot be served as the new result.
- After this versioned key change, the latest Preview deployment (`dpl_HcUqbdeSFvSAkc9Fs4G1Nf551nTG`, commit `83dc25167bce5b02e0cc8314a9288d3a531a36e1`) is READY. Its public weekly endpoints return HTTP 503 `WEEKLY_POPULAR_EPISODES_NOT_PREWARMED` because no new-criterion cache has been generated in Preview. This is intentional fail-closed behavior, not an old ranking being mislabeled as current.
- Preview cron cannot be manually executed in this environment because the cron authorization variable is not configured there. Do not add a public refresh bypass or alter Vercel environment settings to work around it. The real-data generation itself was verified in the isolated sandbox through the existing provider gateway as recorded above.

 
### On-demand generation and cache lifecycle — 2026-11-30 follow-up

- The public `/api/weekly-popular-episodes` endpoint now checks the language-neutral current-week cache key `{ week, criterion }`. On a miss, it starts generation with Vercel `waitUntil`; visitors do not wait for AniList pagination. The existing distributed cache lock is used by `getPersistentCache` so concurrent locale requests share the same generation.
- ES and EN are presentation-only. The selected payload is generated once per completed UTC week and shared by both locales.
- While generation runs, the endpoint checks legacy locale-scoped cache keys (with and without the criterion version) for the same completed window first, then the previous completed window. It returns the cached record's original date window and marks it stale. If none exists, the section is omitted until a later request finds the generated cache.
- Important cache contract discovered during Preview verification: the existing Supabase cache RPC rejects TTL values above 86,400 seconds. The weekly selection TTL is therefore 24 hours and the cron runs daily to refresh the existing cache entry without regenerating it. If the cache is absent/expired, the cron prewarms it; the first public visit also generates on demand. This preserves one weekly generation under normal operation without changing Supabase schema or RPCs.
- Vercel Hobby cron schedules may execute within the configured hour rather than at the exact minute; the daily keepalive is designed for that window.
- Preview verification on deployment `dpl_HYSDsa7oDkVxaQYiZu1xWqmCcjmQ` (branch `feature/renanime-2.0-workspace`): first ES request returned the legacy cached W48 selection while generation ran; next ES and EN requests both returned `X-BAKAZZ-Cache: HIT` with identical payload and `generatedAt=2026-11-30T10:18:27.408Z`. Runtime logs show exactly one `Weekly selection generated` event and one background completion event for W48.
- New Preview Top 5: Tempal: Item no Chikara (Ep. 10), Kusuriya no Hitorigoto 3rd Season (Ep. 9), Fool Night (Ep. 12), Black Clover 2nd Season (Ep. 9), and Tsuihou Sareta Cheat Fuyo Majutsushi... (Ep. 8). Hotaru no Yomeiri is not in the new Top 5.
- Preview homepage returned HTTP 200 and rendered the title `Episodios populares de la última semana` plus the actual date range `23 de noviembre – 29 de noviembre`.
- Regression proof: ran the full test suite on the untouched base commit `7019cfee3f5ed32dfed411b634a63839cd677408`. It produced the same four failures as the current branch: one `poster-fallback.test.ts` assertion and three `ranks.test.ts` threshold assertions. Current weekly suite passes 15/15 and `pnpm build` succeeds; the full suite still reports 4 failures / 64 passes.
- No Supabase schema, RPC, auth, design, or Production changes were made. No cron secret or credential value is documented here.


## Homepage visual updates and next-session handoff — 2026-12-26

The detailed record of the homepage redesign, exact file scope, commits, Preview URLs/statuses, outstanding QA and ready-to-paste next-conversation prompt is maintained in [HOMEPAGE_VISUAL_UPDATES_2026-12-26.md](./HOMEPAGE_VISUAL_UPDATES_2026-12-26.md).

Latest changes recorded:
- `UpcomingReleases.astro`: supplied dark/orange Anton design (`e2d1ce4`).
- `AnimeNews.astro`: full-width orange news section (`722e6f2`).
- `index.astro`: removed homepage community carousel and its 18-profile query; retained exact public Nakamas count (`94ba0d5`).
- `index.astro`: enlarged orange count and reduced white “NAKAMAS” label (`b8e6466`).
- `Navbar.astro`: fixed homepage header, transparent over hero and solid after scrolling (`5c77243`).

At handoff, the latest navbar Preview (`dpl_6hd8tC5RSAmNYTa4xPCzeAGhzVZU`) was still BUILDING. No local `pnpm build` or `pnpm test` was run in that session. The next conversation must re-check current branch HEAD, exact deployment SHA/state, and perform mobile/desktop visual QA before making further changes. Continue exclusively on `bakazz`; preserve all existing Production, Supabase, auth, middleware and no-destructive-change restrictions.

## Ren no Sen collection visual redesign — 2026-12-26

### Scope and implementation
Applied the supplied Ren no Sen visual update exclusively on `bakazz`:

- `src/components/archive/RenCollectionGallery.astro` — full-bleed header collage reusing the first eight available covers from the existing popularity-sorted recommendations (five visible on narrow screens, eight from 768px); split Anton title; watched/recommended statistics; editorial poster wall with featured tiles; accented section headings.
- `src/pages/ren-collection/index.astro` — page top-spacing token for the fixed navbar/full-bleed header and global horizontal overflow clipping.
- `src/components/archive/BookshelfSelection.tsx` — removed pink accents; selected spine and preview action now use white/black styling; preview title uses Anton.
- Existing recommendation/watch data, cover URLs, anime hrefs and translation keys are reused. No new AniList/API requests, Supabase reads/writes, schema changes or authentication changes were introduced.

### Commits
- `0be76844a569083bee54943dcffa9ac42f3cf56b` — `Redesign Ren no Sen collection gallery`
- `23f2d73f02963fcb551f7c3ca50b4d129b8d05b0` — `Make Ren no Sen header full bleed`
- `b5dc2e47094e8f5e7150cc5cdaf5c9a237bb0a98` — `Remove pink styling from Ren no Sen bookshelf`

### Verification
- Branch: `bakazz`; code HEAD: `b5dc2e47094e8f5e7150cc5cdaf5c9a237bb0a98`.
- Vercel Preview deployment for that exact SHA: `dpl_2p9pcYJT72qZhBiAqVok9LeNUTkK`, URL `https://bakazz-mqv66hgfv-rene-webs1.vercel.app`, state READY.
- `/ren-collection/` and `/en/ren-collection/` returned HTTP 200.
- Visual browser review completed at 390px and 1440px. Header collage spans viewport edges; title clears the navbar; mobile poster wall remains within viewport; desktop displays eight collage panels and responsive poster grid.
- `pnpm install --frozen-lockfile`: completed.
- `pnpm build`: passed.
- `pnpm test`: 89 passed, 4 failed (2 suites). The same four failures were already present on the pre-change baseline: one assertion in `poster-fallback.test.ts` and three rank-threshold assertions in `ranks.test.ts`. No related files were changed.
- Build-generated untracked `public/emoji-data/` was removed; working tree was clean after verification.
- Production, Supabase, migrations, middleware, authentication, environment variables and the personal collection data were not modified.

## Ren no Sen bookshelf — inline title wall option B — 2026-12-26

### Implementation
Replaced the bookshelf-spine interaction in `src/components/archive/BookshelfSelection.tsx` with the approved inline title-wall design:

- Anime titles flow as one continuous typographic wall in Anton, uppercase, with orange slash separators.
- Hovered/selected titles turn brand orange; the selected title is underlined.
- Clicking, keyboard focus, and mouse hover preserve the existing selection behavior; touch devices select on tap.
- The selected anime preview appears below a white divider with cover, title and translated “view” link.
- Removed spine columns, random heights, per-item background colors and shadows.
- Uses the existing `items`, cover URLs, anime hrefs and `renCollection.view` translation. No API requests or data changes.

### Verification
- Commit: `bdecf05aaa26140cdf1b3a22f171afecfee0d21c` — `Replace bookshelf with inline title wall selection`.
- `pnpm install --frozen-lockfile`: completed.
- `pnpm build`: passed.
- `pnpm test`: 89 passed, 4 failed (same pre-existing failures in `poster-fallback.test.ts` and `ranks.test.ts`).
- Working tree cleaned of generated `public/emoji-data/`.
- No production, Supabase, migrations, middleware, authentication, environment variables or personal collection data were modified.

## Search visual redesign — 2026-12-26

### Implementation
Applied the supplied display-only Search redesign on branch `bakazz`:

- `src/components/search/SearchView.tsx`: updated page title, white pill search input, outlined filter trigger, filter sheet typography, selected chip/button states, and matching search-result layout styles.
- `src/components/search/SearchDisplay.tsx`: added the shared section-title treatment (first word white, remaining words orange) and retained the existing discovery rails, awards timeline and results-list data contracts.
- `src/components/search/SearchDisplay.css`: added Anton typography, orange accents, larger rounded posters, highlighted ratings, oversized latest award year, outlined historical years, and rounded result rows.
- Existing AniList/API requests, query debounce, genre/year/status filters, result counts, pagination, sorting/deduplication, localization and anime href generation were retained. No API, database, auth or personal data changes were intended.

### Commits
- `1300fb7e63b4e2d90f3429eb6bb689e1ea33331c` — `Apply redesigned search page display`
- `b7f0173ff0342d2bc81e5c01f981204a3c8cb34b` — `Add typographic search discovery and results display`
- `7188ccfc68e25d295256b63041f97151f083ac9a` — `Style redesigned search discovery and results`

### Verification
- Final component commit: `7188ccfc68e25d295256b63041f97151f083ac9a`; documentation follow-up: `ccb6c4a5dff57a1dd1c4b485fa1ff557e896cf08`.
- `pnpm install --frozen-lockfile`: completed; `pnpm build`: passed.
- Full `pnpm test`: 89 passed, 4 failed in the same two pre-existing unrelated suites recorded in the Ren no Sen verification (`poster-fallback.test.ts` and `ranks.test.ts`). No related tests or modules were changed.
- Vercel Preview for the final component commit: deployment `dpl_AqTVc2p76WGs7ne9EvLcm837ksaS`, URL `https://bakazz-l9odepw1a-rene-webs1.vercel.app`, state READY. The documentation-only follow-up deployment `dpl_BjqS3SJeukPHYDeuADmV8zCrttiF` also reached READY.
- `/buscar/` and `/en/search/` both returned HTTP 200.
- Browser review confirmed the new search heading, white input pill, discovery rails, mobile two-line section headings, filter sheet, and white selected genre chip. Desktop review was performed at the available 1280px browser width; the supplied test-page evidence covers 390px and 1440px. A separate exact 390px/1440px browser overflow measurement on the deployed Preview was not completed.
- Preview only; not promoted to Production. No Supabase, migrations, auth, middleware or environment changes.


## Search genre rails — 2026-12-26

- Active branch for this work: `bakazz`.
- Search discovery order: New discoveries, Most viewed, Hidden gems (conditional), then Action, Comedy, Thriller, Sports and Slice of Life genre rails, followed by Anime of the Year winners.
- Genre rails reuse the existing `/api/anime-search?genre=...` filter. Requests are loaded sequentially; an individual genre failure does not block the remaining rails. Results are deduplicated by anime ID and normalized title.
- Each genre rail links to the existing localized Search route with its `genre` query parameter. No new API modes, tables, migrations or database changes are introduced.
- Added the six Search category/see-all translation keys to both Spanish and English dictionaries.
- Verification boundary: API and localized routes were checked in Preview. Browser hydration and exact visual overflow at 390px/1440px still require a real-browser review.


## Debates feed redesign — 2026-12-26

- Replaced `src/pages/community/debates/index.astro` with the supplied `debates_index.astro` implementation.
- Sort filters are typographic Anton tabs; categories are inline Inter text links separated by orange slashes on mobile and become vertical lists in the desktop sidebar.
- Desktop layout uses a sticky left control column and a right debate feed. The visual system uses black, white and the BAKAZZ orange accent.
- The same category treatment is applied to the category choices in the publish composer. Existing Supabase reads, debate publishing, likes, comments, reports, image handling and search behavior were retained from the supplied file.
- Replaced the four remaining pink `#ec4899` accents in `src/components/community/WeeklyDuelPreview.astro` with the brand orange `#f94b24`.
- Commits: `bb22535fcf53a13d08b909a9ef0417882bc2601a` (Debates page) and `d5dacea5c74e6613dcb838f958ca35560254d6e6` (duel preview accent).
- Verification: Vercel Preview build and localized route checks are pending. Supabase, database schema, migrations, auth configuration and Production were not modified.


## Debate composer — creation flow fixes — 2026-12-26

- Added an AniList-backed autocomplete to the optional related-anime field using the existing `/api/anime-search?q=` endpoint. Selecting a result stores its AniList ID; editing the text clears the selected ID so free text cannot masquerade as a valid association.
- Added safe DOM-rendered suggestion options, a short debounce, request cancellation, and empty-result messaging.
- Added an avatar image error fallback to `/images/profile-avatar-placeholder.svg` for broken profile image URLs.
- Corrected server-side image framing to use the same 4:3 crop window as the client preview, including both horizontal and vertical focal position fields. The resulting WebP is normalized to 4:3.
- Files changed: `src/pages/community/debates/index.astro` and `src/pages/api/community/debates.ts`.
- Commits: `f45ccfc` (composer autocomplete and avatar fallback), `10e373e` (server image crop alignment).
- No database schema, migrations, auth policy, Supabase configuration, or Production changes.
- Verification pending: Vercel Preview build, page response, and AniList search endpoint behavior. Actual browser interaction and image-upload persistence still require a signed-in browser test.


### Preview verification — composer fixes (2026-12-26)

- Vercel Preview for commit `17f5798`: READY at `https://bakazz-1bql5bpp2-rene-webs1.vercel.app`.
- `/community/debates/` and `/en/community/debates/`: HTTP 200 with the expected language attribute.
- Existing AniList search endpoint tested with `q=one piece`: HTTP 200, `success:true`, results include AniList IDs, English/Romaji titles and years.
- Crop math checked against the browser preview formula for landscape, portrait and square images at multiple zoom/focal positions; server and client crop windows matched (at most 1 px rounding difference).
- The Preview request was unauthenticated, so the signed-in composer fields were not server-rendered in that check. No real signed-in publish/upload test or interactive browser test has been performed yet.


## Debate composer visual restoration — 2026-12-26

- Replaced only `src/pages/community/debates/index.astro` with the user's merged, current file (`Texto pegado(20261226-122429).txt`).
- The merged file retains the AniList anime autocomplete, selected anime ID behavior, broken-avatar fallback, debate feed/filter/search interactions, and includes the orange composer sheet, conditional 4:3 image frame, single-row horizontal category rail, and touch drag/pinch/double-tap framing controls.
- Deliberately did not modify `src/pages/api/community/debates.ts`; the current API already supports the 4:3 crop and horizontal/vertical focal positions.
- Commit: `9e67376de690b17016ee864250a9c51a8e117bab`.
- Production and database were not changed. Preview build and live page verification are pending.


### Preview verification — orange composer restoration (2026-12-26)

- Vercel Preview for code commit `9e67376`: READY at `https://bakazz-q0t6e1iu7-rene-webs1.vercel.app`.
- Spanish and English debate routes return HTTP 200.
- Compiled page stylesheet contains the orange composer panel, 4:3 image frame, single-row horizontal categories, and coarse-pointer touch rules.
- The merged source retains the anime autocomplete and avatar fallback; the current API file hash remained unchanged during this update and still includes the 4:3 crop plus horizontal/vertical position handling.
- The Preview request was unauthenticated. Signed-in touch gestures and a real image upload/publication remain to be tested manually.


## Profile header name and typography — 2026-12-26

- Replaced `src/components/profile/ProfileHeader.astro` with the supplied shared header: display name and handle are separate, the name/headline/stat values use bold Inter, and the section headings remain controlled by the profile sections component (Anton retained there).
- Replaced `src/pages/profile/index.astro` with the supplied owner-profile version. It passes `profile.name || `@${profile.aka}`` as the display name and updates the visible name/handle immediately after a successful profile save.
- Updated `src/pages/u/[aka].astro` so visitor profiles use `profile.name` with the same @handle fallback rather than passing the handle as the display name.
- Commits: `8baf6c2` (shared header), `a0c4e96` (owner profile), `2beb3bf` (visitor profile).
- No API, database, migration, authentication, or Production changes were made.
- Preview build and authenticated profile rendering/edit-save behavior still require verification. The supplied layout check was performed in a sandbox, not against live profile data.


## Profile display-name single-line and 24-character limit — 2026-12-26

- Replaced `src/components/profile/ProfileHeader.astro` with the supplied version. The visible display name is normalized for repeated/edge whitespace and rendered on one line with ellipsis when it exceeds the available width; mobile typography is adjusted in the supplied responsive styles.
- Replaced `src/pages/profile/index.astro` with the supplied version. The editor field has `maxlength="24"`; input handling converts tabs/newlines and repeated spaces to a single space; the save payload and immediate post-save display normalize whitespace and cap the name at 24 characters.
- The profile API was intentionally not changed. Its existing server-side limit remains 40 characters, as requested. Existing longer names are not deleted from storage; the header clips visually with ellipsis.
- Commits: `4e671fc` (shared profile header), `6e2c39b` (owner profile editor and save behavior).
- The supplied 390px/1440px sandbox check is recorded as such; it is not a real-data or browser test. Vercel Preview build and authenticated save behavior remain pending verification.
- No database, migrations, auth API, or Production changes were made.


## Profile editor and presence refresh — 2026-12-26

### Implementation
- Replaced `src/components/profile/ProfileHeader.astro` with the supplied shared header: online/offline state is shown with a green/grey dot and localized label; the owner edit pencil is positioned at the upper-left of the cover; the avatar has no colored ring; rank remains a star-and-label treatment; Instagram and TikTok use recognizable inline SVG icons; genre tags are no longer rendered.
- Replaced `src/pages/profile/index.astro` with the supplied owner profile implementation: the editor opens as a full-screen panel sliding in from the right, closes via the back control or Escape, includes cover/avatar previews and upload/crop flows, and retains profile fields, privacy control, save action and account deletion action. Saving updates the visible social icons and closes the editor after a successful response.
- The owner profile explicitly passes `online={true}`. Visitor profiles already calculate presence from `last_seen_at` using a 150,000 ms threshold and pass the boolean to the shared header; the shared component now renders that state consistently. The existing visitor page was not replaced in this change.
- The editor continues to use the existing profile and media endpoints. No API, database schema, migrations, auth configuration or Production changes were made.

### Verification boundary
- The supplied screenshots and sandbox checks are user-provided evidence at 390px. They do not establish a real authenticated Preview test. Verify the deployed Preview with a signed-in session, including opening/closing the editor, uploading/cropping avatar and cover, saving social handles, presence state on another user's profile, and account deletion confirmation (do not execute deletion as part of QA).
- Astro/esbuild checks reported by the user apply to their sandbox. A fresh repository build and Preview deployment still need to be checked.

### Commits
- `42708ceba86008e87f77d393db52058b59cd957f` — `src/components/profile/ProfileHeader.astro`.
- `67a60890a6e498e080b52ae6bd4ff246ea4fe5a8` — `src/pages/profile/index.astro`.


### Profile editor build fix — 2026-12-26
- The first Preview for the sliding editor failed in Astro compilation at `src/pages/profile/index.astro:693`. The client script contained TypeScript annotations and generic DOM query calls but was declared as a plain `<script>`.
- Changed only the script declaration to `<script lang="ts">`, preserving the script implementation and runtime behavior.
- Fix commit: `d6dc6e9a608e084879809287d54ad3b2ef9843dc`.
- Rebuild/Preview verification is pending. No API, database, auth or Production changes.


### Follow-up profile script compatibility fix — 2026-12-26
- The first correction (adding `lang="ts"`) did not resolve Astro's compiler error in the deployed build. The inline browser script still failed at the same source location.
- Reworked the inline script to plain JavaScript: removed TypeScript parameter annotations, DOM generic arguments, type assertions and typed local declarations. No application flow or API contract was intentionally changed.
- Fix commit: `7dab3b1393df5801e6266ab9e80ad8e5a7d8bde8`.
- Vercel Preview rebuild and authenticated interaction checks are pending.


### Restore complete profile editor source after truncated update — 2026-12-26
- Root cause of the repeated Astro error: the GitHub file-fetch response used for a later edit was truncated at approximately 60 KB. Rewriting the page from that incomplete response removed the end of `src/pages/profile/index.astro`, leaving the inline script unterminated. Astro reported the resulting parse failure at the script's opening line (around 693), which obscured the actual cause.
- Restored the complete 65,242-character owner profile page from the original supplied attachment, including the closing script and all editor logic. Declared the inline script as `<script lang="ts">` because its source uses TypeScript annotations and DOM generics.
- Restore commit: `4d457b815f40455d59fbe6ac150b67acd0ea957c`.
- Rebuild/Preview verification pending. No API, database, auth or Production changes.


### Astro profile editor script processing correction — 2026-12-26
- Confirmed the root cause: Astro treats a `<script>` tag with attributes such as `lang="ts"` as an inline script and does not process/bundle its TypeScript syntax. That caused browser syntax errors and prevented all delegated profile controls from running.
- Restored the exact supplied owner profile page source, changing only the script tag back to plain `<script>`. The TypeScript annotations and DOM generics remain intact; no type stripping or button changes.
- Fix commit: `0976c474dde9898d77322e73c1888c437acad41e`.
- Awaiting Preview build and route verification. No API, database, auth or Production changes.


### Compact profile editor and unified camera controls — 2026-12-26
- Applied the supplied `src/pages/profile/index.astro` version. Verified its complete `<script>` section is byte-for-byte identical to the current repository version; the existing plain `<script>` and all TypeScript annotations are preserved.
- Applied the compact editor CSS: 112px cover, 68px avatar, tighter field spacing, 42px controls, 76px bio field, in-flow save action, and delete-account action below it; username remains a single outlined control.
- Unified cover/avatar camera icons: same SVG appearance and 18px dimensions, pure black stroke on white controls (not gray).
- No API, database, auth or Production changes. Preview verification pending.
- Commit: `f9c8d267a79627081207d349d9f7d0d5b306a41c`.


### In-place profile image cropper — 2026-12-26
- Replaced `src/pages/profile/index.astro` with the complete user-supplied file (not a partial patch). It includes the compact editor and camera styling from the prior update.
- Added a banner `Ajustar` action when a cover exists; it fetches the current cover and opens the cropper without selecting a new file.
- Added avatar tap-to-adjust using the existing avatar URL; the separate white camera control continues to open the file picker.
- New gallery selections open the cropper as an overlay over the editor. Applying exports a JPEG and uploads it through the existing `/api/auth/profile/media` endpoint; the preview updates in place.
- Download failures display the requested localized red-status message. Avatar crop uses a circular frame and supports touch drag/pinch; cover uses a wide crop frame.
- No API, database, migration, auth API or Production changes. Real authenticated upload and physical-mobile interaction remain unverified.
- Commit: `065d738d6a9d86ef0801a0da9b01879645d5fbfa`.


### Full-screen touch image cropper — 2026-12-27
- Replaced `src/pages/profile/index.astro` with the complete newly supplied file, superseding the previous cropper implementation.
- Cropper is now a full-screen black surface with no panel card or visible zoom slider. Header remains at the top; Cancel/Apply actions fill the bottom row with 52px minimum height and safe-area padding.
- Pointer gestures are captured across the cropper surface: one pointer pans, two pointers pinch-zoom. Pointer events on action buttons are excluded; outside-tap dismissal is not registered. Cancel and Escape close the cropper.
- Avatar uses a circular white guide with dimmed exterior; cover retains mobile/desktop dashed framing guides.
- Existing image selection, current-image adjustment, upload, profile preview sync and 24-character display-name behavior are retained from the supplied complete file.
- No API, database, migrations, auth API or Production changes. A real authenticated upload and physical-device gesture feel remain unverified; sandbox simulation is user-reported.
- Code commit: `057c68340d24ae09b8f1f0c57bd694b53974b108`.


### Profile editor header spacing — 2026-12-27

- Replaced the complete `src/pages/profile/index.astro` with the supplied full-file version.
- Changed only the edit-screen header layout on top of the existing profile editor and full-screen cropper behavior: cover area is 150px high; cover action buttons remain on one row with compact sizing; avatar is 76px and sits clear of the first form field.
- Preserved the existing cropper implementation, profile fields, save flow, social validation, account deletion flow, and profile sections.
- The supplied screenshot is a reference for the intended 360px mobile layout. The change has not been verified against a signed-in live profile or a physical mobile device in this session.
- Production was not changed; work remains on branch `bakazz`.


### Character favourites sticker collage — 2026-12-28

- Replaced the complete `src/pages/profile/characters/index.astro` with the supplied full-file version.
- Character favourites now use a dense responsive CSS Grid: 3 columns by default, 5 from 700px, and 7 from 1000px; every 11th card is a 2×2 feature tile.
- Added irregular sticker rotations, white borders, flat dark shadows, always-visible one-line character labels, anime title on feature tiles, and the orange remove-favourite heart control with an expanded hit area.
- Preserved the existing Supabase reads, total count, AniList anime-title lookup, initial 12 items, API-based pagination in batches of 12, remove-favourite endpoint, count updates, and empty/error states. No schema, API, or unrelated profile pages were changed.
- No `lang="ts"` script attribute was introduced. This file replacement does not establish that the wider repository-wide pink-colour grep is clean.
- The supplied screenshots are visual references only; this session has not authenticated against a live profile or verified the real character data in a browser.
- Work remains on branch `bakazz`; Production was not changed.


### Profile “Ver todos” pages and sections — 2026-12-28

- Applied the six full-file replacements from `BRIEF_CHATGPT_perfil_ver_todos.md` on branch `bakazz`, in the requested three grouped commits:
  - `src/pages/profile/anime-favorites/index.astro` and `src/pages/profile/characters/index.astro`: server-side counts from the existing `anime_like_totals` and `character_like_totals` views; compact like pills; responsive orange collage; character cards uniform in size; heading spacing and scale updated.
  - `src/components/personal-library/PersonalLibraryView.tsx`: black library layout with orange accents and white load-more/empty-state actions.
  - `src/components/profile/ProfileSections.css`, `ProfileSections.tsx`, and `LikeCount.tsx`: editorial Anton headings, orange accents/hearts, white “See all” actions, library tabs and debate list styling, two-column desktop layout.
- Preserved the existing anime 24-item `loadNextBatch` flow, character `/api/profile/character-favorites` pagination, and unlike endpoint. No database schema, migration, or API changes were made.
- The six committed files were fetched back from GitHub and matched the brief's code blocks byte-for-byte (apart from the final newline).
- Commit 1: `e788cdecd1cc838dad6ba9cfb65cf181d04c58a8`.
- Commit 2: `80840ae308d77dc72a5eb49f5d87fe58dd0d79d6`.
- Commit 3: `f223ec25510e106696107670e74471af5ce88299`.
- Preview deployment was triggered for commit 3. Vercel ran `pnpm run build` (which invokes the repository's `prebuild` and `astro build` scripts); at documentation time the deployment was still completing the Astro/Vercel build hook. Final READY state and authenticated 390px screenshots are not yet verified.
- No Production deployment or database changes were made.


### Profile “Ver todos” visual corrections — 2027-01-02

- Replaced the complete `src/pages/profile/anime-favorites/index.astro`, `src/pages/profile/characters/index.astro`, and `src/components/profile/ProfileSections.css` files from the new user-supplied correction brief.
- Added `:global(...)` selectors for cards and child elements created by JavaScript in the anime and character favourites pages so Astro scoped CSS applies to dynamically created elements.
- Character favourite count pill is now the remove-favourite button itself; it displays the orange heart and compact count, with a white background when other users also liked the character. The existing unlike endpoint and character pagination endpoint remain unchanged.
- Main profile section headings use white Inter bold at 20px (22px desktop), on one line. The larger Anton display headings remain on the “Ver todos” pages.
- Commit: `56590a78f956d40edfd0e4def70f956f161c79ad`.
- No database schema, migrations, production changes, or API changes were made. Preview build and authenticated 390px screenshots are pending verification.


### Hide counters on profile favourite pages — 2027-01-02

- Replaced the complete `src/pages/profile/anime-favorites/index.astro` and `src/pages/profile/characters/index.astro` files from the updated user brief.
- Removed the visible header counter/bubble on both “Ver todos” pages. The existing `#favorite-anime-total` and `#liked-character-count` elements remain in the DOM with `hidden`, preserving the JavaScript dependencies used for pagination and favourite removal.
- No other page layout, card styling, like controls, pagination logic, API routes, or database behaviour was intentionally changed.
- Code commit: `6abc926c6645081e6cd8e34c27df48a1f0047fe4`.
- Preview build and authenticated visual verification are pending. No Production or database changes were made.


### Cached AniList media endpoint — 2027-01-02

- Added `GET /api/anime-media` with `ids` (up to 24 canonical AniList IDs) and `mal` (MyAnimeList ID resolution) modes.
- The endpoint uses the existing `requestAniList` gateway and `getPersistentCache`; response headers enable Vercel CDN caching. No migrations, tables, secrets, environment files, auth, middleware, or Production changes were made.
- Updated `src/pages/profile/anime-favorites/index.astro` to fetch cached media in batches while retaining the user's favourite order and the existing collage styling/hidden total element.
- Updated `src/components/personal-library/PersonalLibraryView.tsx` to load library media through the endpoint in batches of 24.
- Updated `src/data/personal-library.ts` so `mal-…` IDs resolve through `/api/anime-media?mal=` before saving.
- Code commit: `60cc54024f51502595ff1e256915d234d13acdbb`.
- Validation still required: Vercel Preview `READY`, live endpoint success/cache behaviour, authenticated favourites/library rendering, and an actual MAL-ID save. The endpoint has not yet been verified against live AniList from Preview. If logs show persistent-cache `BYPASS`, check that the existing `ANIME_SEARCH_CACHE_TOKEN` is configured in Preview; do not share the secret.

- Follow-up correction: fixed the two regex literals in `src/data/personal-library.ts` to use JavaScript digit escapes (`\d`) rather than matching a literal backslash. Commit: `3f8dd84cbfc53936207a3fb99a20fa14c56600ca`.


## Capacity audit — 2027-01-02 (no code or infrastructure changes)

### Preview baseline
- Current `bakazz` Preview deployment `dpl_BLHoXK4kC6EHGHmW7ZZBepgfcx5G` reached `READY` at commit `fe4ce93d82d8a66f8475e3695b56f9f93dcc770d`.
- Preview homepage returned HTTP 200.
- `/api/anime-media?ids=abc` and `/api/anime-media?mal=0` returned HTTP 400 with `INVALID_IDS` and `INVALID_MAL_ID`, respectively.
- `/api/anime-media?ids=1,20,21` returned HTTP 200 and three AniList records. This was one live provider-backed test; do not treat it as load testing or permission to expand cache retention.

### Confirmed capacity gaps in current implementation
- `src/lib/server/anilist-gateway.ts` uses four distributed claim/release slots to limit concurrent calls; it does not pace requests to a global requests-per-minute budget. Its fallback without `ANIME_SEARCH_CACHE_TOKEN` is a per-instance in-memory concurrency cap of two, not a distributed limiter.
- Gateway retries are capped at two by default, but a 429 `Retry-After` value is clamped to at most eight seconds before retry. This can retry earlier than the provider's requested cooldown. There is no circuit breaker or explicit bounded waiting queue.
- `src/lib/server/persistent-cache.ts` deduplicates within one runtime using an in-memory map and uses shared claim/release RPCs. For non-weekly namespaces, if a shared claim is not obtained after waiting, execution can still proceed to the loader; concurrent Vercel instances may therefore duplicate upstream work.
- Persistent cache currently stores provider response bodies using caller-provided TTLs. `/api/anime-media` currently requests seven days for media and 30 days for MAL mapping, and sets one-day CDN freshness plus seven-day stale-while-revalidate. These are existing implementation values, not legal approval. Do not expand or rely on these retention periods until AniList responds in writing.
- The current persistent-cache read path does not expose a general stale entry for safe stale-if-error serving. This must not be added for AniList payloads until permitted.

### Safe next engineering sequence
1. Keep Production and database schema untouched; preserve the current Preview baseline.
2. Inventory every AniList call site and classify by user action, fields, request frequency and whether it bypasses the gateway. Do not start bulk ingestion or a permanent catalogue.
3. Design a globally paced distributed limiter with strict Retry-After handling, bounded queue, per-key in-flight deduplication and circuit breaker. Validate the design against the existing Development RPC primitives before implementation; no assumption that four locks equal a 20/minute rate limit.
4. Add privacy-safe operational metrics: provider status, latency, queue depth/wait, retry count, cache status and limiter saturation. Never log secrets or unnecessary provider payloads.
5. Separate BAKAZZ-owned user data from provider-derived metadata and keep public CDN caching separate from personalized responses.
6. Revisit provider-response caching and CDN retention only after AniList's written clarification. No schema migration or catalogue import is authorized by this audit.
7. Run controlled load tests against local mocks/stubs first, not AniList. Test burst traffic, same-ID request coalescing, 429 cooldown, 5xx circuit breaking, queue saturation and Supabase degradation before any live-provider test.

### Verification boundary
- The checks above are HTTP smoke tests only. No `pnpm test`, local `pnpm build`, authenticated browser flow, concurrency test, load test, Supabase capacity test or physical-device test was run as part of this audit.
- No source code, schema, Supabase settings, Vercel environment variables, Production deployment or Production maintenance setting was changed.
