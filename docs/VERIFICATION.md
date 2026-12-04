# Verification report

Last run: 4 December 2026 (feature round, starting from commit `9acc3df`), in a Linux cloud workspace. Nothing from
this round is committed, deployed or applied to a hosted database.

## Results

| Check                          | Result                                                                     | Environment                                                                                          |
| ------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ESLint, Prettier               | Passed                                                                     |                                                                                                      |
| Type check                     | Passed                                                                     |                                                                                                      |
| Unit tests                     | 168 of 168 (113 before this round)                                         |                                                                                                      |
| Server route tests             | 8 of 8                                                                     | Built server with a placeholder Supabase address                                                     |
| Database tests                 | 240 of 240 (117 before)                                                    | **Plain PostgreSQL 16 with a Supabase shim**                                                         |
| Browser tests                  | 64 of 64 (55 before)                                                       | Production build, Chrome, against a **temporary stand-in for Supabase**                              |
| Board and timeline, dev server | 22 of 22                                                                   | `pnpm test:e2e:dev`, same stand-in                                                                   |
| Production build               | Passed                                                                     | One deprecation warning (`css.devSourcemap`); no bundle size warning; largest JavaScript file 427 kB |
| `pnpm audit`                   | No known vulnerabilities                                                   |                                                                                                      |
| Rollback scripts, 4 December   | Passed                                                                     | See [DEPLOYMENT.md](DEPLOYMENT.md#rolling-back)                                                      |
| Database read times            | See [PERFORMANCE.md](PERFORMANCE.md#reads-after-the-4-december-migrations) | Local only                                                                                           |
| Visual check                   | Time, templates and followers screens                                      | Screenshots by eye: no page overflow, no console errors                                              |

Database tests by file: security 51, account recovery 19, card refresh 10, hardening 7, features 30, development links
31, time tracking 34, task templates 34, followers 24.

No dependencies and no environment variables were added.

## 4 December: what was added to the tests

- Unit: GitHub address parsing, durations and week totals, template lines and descriptions, query keys, followed-task
  notice wording.
- Database: who can read and write each new table, one running timer per person, departures, template scope and limits,
  who is notified once and who is not.
- Browser (nine new): development links and viewer access (2), timers across reloads and tabs, manual entries and viewer
  access (3), saving and using templates (2), a viewer following a task (1), blur behind floating panels (1).

Account repair, the Content Security Policy check and the performance measurements of 3 December were not repeated.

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
- Any of the nine migrations after the first seven on PostgreSQL 17 or real Supabase
- Real Supabase Auth (confirmation and reset emails, real session expiry), data API, Storage and Realtime
- Live database change events from real Supabase; only the stand-in's imitation was exercised
- `pnpm test:db` and `pnpm db:types` through the Supabase CLI; database types were updated by hand
- The GitHub Actions workflow, which has never run
- Google sign-in with this version, GitHub sign-in, Resend delivery, the scheduled jobs, Vercel
- The timeline on a project with hundreds of dated tasks
- Time reports, templates and follower notices with large amounts of data
- The new migrations against a copy of your real data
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
