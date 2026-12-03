# Verification report

Last run: 3 December 2026 (second pass, starting from commit `736fd91`), in a Linux cloud workspace.

## Results

| Check                          | Result                               | Environment                                                                                                                                  |
| ------------------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint, Prettier               | Passed                               |                                                                                                                                              |
| Type check                     | Passed                               |                                                                                                                                              |
| Unit tests                     | 113 of 113                           |                                                                                                                                              |
| Server route tests             | 8 of 8                               | Built server with a placeholder Supabase address                                                                                             |
| Database tests                 | 117 of 117                           | **Plain PostgreSQL 16 with a Supabase shim**                                                                                                 |
| Browser tests                  | 55 of 55                             | Production build, Chrome, against a **temporary stand-in for Supabase**                                                                      |
| Board and timeline, dev server | 22 of 22                             | `pnpm test:e2e:dev`, same stand-in                                                                                                           |
| Production build               | Passed                               | No bundle size warning; see [PERFORMANCE.md](PERFORMANCE.md)                                                                                 |
| Content Security Policy        | No violations                        | Main screens of the production build, locally                                                                                                |
| Account repair                 | Passed                               | Deleted a test account's profile and preferences, then all its memberships, in the local database; reloading rebuilt them without duplicates |
| Rollback scripts               | Passed                               | Schema returned to that of the first seven migrations; 51 original tests passed; the four applied again                                      |
| Performance measurements       | See [PERFORMANCE.md](PERFORMANCE.md) | Local only                                                                                                                                   |
| `pnpm audit`                   | No known vulnerabilities             | After two scoped overrides; see [SECURITY.md](SECURITY.md#dependencies)                                                                      |

Database tests by file: security 51, account recovery 19, card refresh 10, hardening 7, features 30.

## Second pass: what changed in the tests

At `736fd91` all 9 board tests failed. The board itself behaved correctly; the tests counted the "+ Add task" footer,
now inside the drop area, as a card. The checks now count cards and also require the footer to stay below them. Six board
tests were added (drop below the footer, filtered view, sorted view, work-in-progress limit, repeated and late live
updates, touch) and two live-update tests.

Database re-check of the migrated schema: row level security on every `public` table, no `security definer` function
without a pinned `search_path`, nothing callable and no table readable without signing in.

The timeline added 13 unit tests (date arithmetic, rescheduling, headers, connectors) and 7 browser tests: bars and
zoom, drag and resize with a reload, keyboard, cancelled and refused changes, dependencies with another user's changes
and filters, a read-only viewer, and a 390-pixel screen. Light and dark screenshots were checked by eye.

## Board drag-and-drop

An earlier version of this report listed the duplicate-card bug as fixed. That was wrong for the development server:
only the built app had been tested. The same nine board tests, run on commit `63b5841`:

| Server     | `63b5841`     | With the current fix |
| ---------- | ------------- | -------------------- |
| `pnpm dev` | 7 of 9 failed | 9 of 9 passed        |
| Built app  | 9 of 9 passed | 9 of 9 passed        |

One of the nine moves a single task between columns more than 20 times and checks after every move that it is on the
page exactly once and that each column's count matches its cards.

## What this does and does not prove

Real Supabase was not available: the workspace could not download its container images. The stand-in ran the real
migrations on PostgreSQL and imitated Auth, the data API, Storage, and Realtime broadcast, presence and database change
events. It is not part of this repository.

**Not verified:**

- Anything on your hosted Supabase project or the live site: neither was accessed
- The four new migrations on PostgreSQL 17 or real Supabase
- Real Supabase Auth (confirmation and reset emails, real session expiry), data API, Storage and Realtime
- Live database change events from real Supabase; only the stand-in's imitation was exercised
- `pnpm test:db` and `pnpm db:types` through the Supabase CLI; database types were updated by hand
- The GitHub Actions workflow, which has never run
- Google sign-in with this version, GitHub sign-in, Resend delivery, the scheduled jobs, Vercel
- The timeline on a project with hundreds of dated tasks
- Safari, Firefox and physical touch devices (touch was exercised only as emulated input in Chrome)
- A formal accessibility audit, a penetration test and load testing

Treat the first CI run and the production checks in [MANUAL_TASKS.md](MANUAL_TASKS.md) as required steps.

## Readiness

| Purpose            | Assessment                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Local development  | Ready                                                                                      |
| Production testing | Ready once you have backed up and applied the migrations                                   |
| Public demo        | Not yet: needs a passing CI run, the dashboard checks, production checks and your own SMTP |
| Portfolio          | Not yet: same as above, then screenshots. State that Vercel's free plan is non-commercial  |
