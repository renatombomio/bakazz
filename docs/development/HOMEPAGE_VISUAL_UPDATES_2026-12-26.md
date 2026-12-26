# Homepage visual updates — 26 December 2026

## Purpose

This document records the latest homepage visual changes in BAKAZZ and provides a precise handoff for the next development conversation.

Repository: `renatombomio/bakazz`  
Active branch: `bakazz`  
Scope: homepage sections, community counter and homepage navbar.  
Production: untouched. All work described here targets Preview only.

## Changes committed

### 1. Upcoming releases

File: `src/components/home/UpcomingReleases.astro`  
Commit: `e2d1ce4b948f4127db3e9c6f87c170230fb239ca`  
Message: `Replace upcoming releases with supplied visual design`

The component was replaced in full with the implementation supplied on 26 December.

Visual result intended:
- Large Anton heading, split across two lines on mobile; first line white and remaining title orange.
- Month labels in orange Anton with a thin divider.
- Posters with orange date badges and uppercase Anton anime titles.
- Orange horizontal progress indicator.
- No pink hover/focus treatment in this component.

The chronological data sorting, month grouping and carousel script were preserved from the supplied file. The supplied Props type still declares optional display data `subtitle` as required in the labels type, although the component does not render or use it. The homepage call in `index.astro` does not pass a subtitle.

Preview deployment for this commit:
- URL: https://bakazz-j7129zsz5-rene-webs1.vercel.app
- Deployment: `dpl_xEEuuASwZm9yVEdjHQsBU9eGq2n3`
- Last observed state: READY.

### 2. Anime news section

File: `src/components/home/AnimeNews.astro`  
Commit: `722e6f25620863198dadcd50b30909b209cfcdf0`  
Message: `Restyle anime news as full-width orange section`

The component was replaced with the supplied orange-section design.

Visual result intended:
- Full-width orange background using `var(--color-brand, #f94b24)`.
- Anton title in black, with the terminal period white for the single-word title.
- Lead story remains a large image card with a dark gradient and white headline.
- Secondary stories use black headlines, dark metadata, stronger black dividers and rounded thumbnails.
- Hovered headline/link becomes white; focus outline is black for contrast against orange.
- Desktop uses a two-column lead/list layout; mobile stacks the lead above the list.

The component still receives the same items, source, publication timestamps, URLs and `moreHref` inputs. No news API, data-selection or navigation logic was changed. The subtitle prop is now optional and is no longer rendered.

Preview deployment:
- URL: https://bakazz-js1wshypb-rene-webs1.vercel.app
- Deployment: `dpl_Coy2AaLEArSNRnnbod24vP2Q59j4`
- Last observed state: READY.

### 3. Community carousel replaced by Nakamas counter

File: `src/pages/index.astro`  
Commit: `94ba0d54f648166c6676e13ab6a44699cfabc14a`  
Message: `Simplify homepage community to Nakamas counter`

Changes:
- Removed the `HomeCommunity` import and component usage.
- Removed the query that fetched up to 18 profile rows for the community carousel.
- Kept one exact-count Supabase read against `profiles`, with the existing criteria: `is_private = false` and `aka IS NOT NULL`.
- No data is written and no schema/migration is involved.
- Counter label changed from “otakus” to “Nakamas”; aria-label now says “Nakamas registrados” / “Registered nakamas”.
- `HomeCommunity.astro` was not deleted; it remains in the repository unused by the homepage.
- The number uses the orange brand token; “NAKAMAS” uses white Anton.

Preview deployment:
- URL: https://bakazz-l4650qfx6-rene-webs1.vercel.app
- Deployment: `dpl_6ntWQsWhN7TJDZxNJthts3cysnoC`
- Last observed state: READY.

### 4. Counter typography adjustment

File: `src/pages/index.astro`  
Commit: `b8e646606cc2199eaab1eff1f9a5c9bbee1c23d4`  
Message: `Increase Nakamas counter number and reduce label size`

Only the counter typography was changed:
- Number: `clamp(72px, 20vw, 160px)` in Anton, orange.
- “NAKAMAS”: `clamp(36px, 10vw, 88px)` in Anton, white.
- Layout, counter query and text were not changed.

Preview deployment:
- URL: https://bakazz-a1zuu0ytd-rene-webs1.vercel.app
- Deployment: `dpl_5TnEzz5CvVcgvgXPQoF7rm4TQdhX`
- Last observed state: READY.

### 5. Homepage navbar fixed/solid-on-scroll fix

File: `src/components/layout/Navbar.astro`  
Commit: `5c7724328f0715febc0fc79bf42ad7fe0d52e90e`  
Message: `Fix sticky transparent-to-solid home navbar`

CSS-only changes:
- `.site-header.is-home` now uses `position: fixed` instead of `absolute`.
- It remains transparent over the homepage hero.
- Added a 0.25-second background/border transition.
- Removed the mobile media rule that forcibly kept `.site-header.is-home.is-solid` transparent.
- Solid state now uses `rgba(10,10,12,.94) !important` and the theme border with `!important`, so the earlier transparent declaration cannot override it.
- Existing scroll observer still toggles `is-solid` when the hero bottom reaches the header height.
- No MobileMenu component, route, auth or navigation behavior was intentionally changed.

Preview deployment:
- URL: https://bakazz-8q3m00s4f-rene-webs1.vercel.app
- Deployment: `dpl_6hd8tC5RSAmNYTa4xPCzeAGhzVZU`
- Last observed state: BUILDING. READY was not confirmed at the time of this handoff.

## Current verification status

The last observed Preview state for the newest commit (`5c77243`) was BUILDING. Do not claim that the latest navbar fix has passed deployment or visual QA until the deployment is checked again.

No local `pnpm build` or `pnpm test` execution was performed during these changes. The GitHub file contents and commits were checked after writing; Vercel Preview states were queried. A READY deployment alone is not visual QA.

## Next conversation — mandatory starting procedure

1. Read `AGENTS.md`, `README.md`, and `docs/development/AI_HANDOFF_AND_WORKFLOW.md`, then this document.
2. Inspect the current `bakazz` HEAD and confirm it contains commit `5c77243` or a later authorized commit. Fetch the current versions of `Navbar.astro`, `index.astro`, `AnimeNews.astro` and `UpcomingReleases.astro`; do not rely solely on this historical record.
3. Check Vercel deployment `dpl_6hd8tC5RSAmNYTa4xPCzeAGhzVZU` and verify the exact SHA and final state. If still building, wait/check again. If failed, inspect logs before changing code.
4. Visually inspect the newest Preview on mobile and desktop:
   - Home hero: navbar transparent at the top.
   - Scroll beyond hero: navbar stays fixed, becomes almost-black and retains readable branding/navigation.
   - Mobile menu: orange panel is not clipped or displaced by the fixed header.
   - Other pages: existing fixed-header behavior remains unchanged.
   - Homepage order and visual rhythm: orange episodes, dark upcoming releases, orange news, dark Nakamas counter/footer.
   - Counter: number clearly larger than “NAKAMAS”.
5. Run `pnpm test` and `pnpm build` if the execution environment is available. Report exactly what ran and its result.
6. Continue only on `bakazz`. Make small scoped commits; after each code commit, verify build and matching Preview deployment. Do not touch Production, Supabase schema/data, middleware, auth, environment variables or unrelated components without explicit authorization.

## Ready-to-paste prompt for the next conversation

Continue the BAKAZZ website updates from the repository, not from assumptions. First read `AGENTS.md`, `README.md`, `docs/development/AI_HANDOFF_AND_WORKFLOW.md` and `docs/development/HOMEPAGE_VISUAL_UPDATES_2026-12-26.md`. Work exclusively on branch `bakazz`; do not create branches or PRs. Inspect the current HEAD and actual source files before making changes. The latest recorded work includes the Upcoming Releases redesign (`e2d1ce4`), orange Anime News redesign (`722e6f2`), Nakamas-only counter and removal of the homepage community carousel/query (`94ba0d5`), larger counter number/smaller label (`b8e6466`), and fixed/solid-on-scroll homepage navbar (`5c77243`). First verify the newest Vercel Preview deployment for `5c77243` and perform the pending mobile/desktop QA described in the handoff document. No local build/test was run in the previous session. Do not modify Production, Supabase, migrations, middleware, auth or unrelated code. For every new code change, use a small commit, run available tests/build, and verify the matching Preview deployment reaches READY before declaring success. Continue with the next requested website update only after the current state is verified.
