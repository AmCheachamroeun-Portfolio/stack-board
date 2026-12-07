# Verification report

## Repository cleanup · 7 December 2026

ESLint, Prettier, Vue/TypeScript checks, 248 unit tests, and the production build passed with the installed tool binaries.
The pnpm launcher could not fetch and verify its pinned registry release. Type checking and build used a loopback URL
and a placeholder key. The cleanup also checked documentation links, the asset manifest, 35 Cloudinary delivery
URLs, archive checksums, and the Git diff. App code, tests, and all 57 migrations were preserved.

The [portfolio verification report](../projects/stack-board/VERIFICATION_REPORT.md) records the earlier full local
test run, including Nitro, pgTAP, and Chromium. Those suites were not rerun for the cleanup.

## Earlier verification history

Last run: 4 December 2026 (Milestone A round, starting from commit `56e3e93`), in a Linux cloud workspace. Nothing
from this round is committed, deployed or applied to a hosted database.

## Continuation from `cdf35eb`

Static source review only. No app, browser, database, test suite, linter, type checker, production build or benchmark
was run for this round. The results below describe the earlier Milestone A source. See the
[current status](knowledge-base/Roadmap/Current%20Status.md) and [manual checklist](MANUAL_TASKS.md).

## Historical results

| Check                        | Result                                                                 | Environment                                      |
| ---------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| ESLint, Prettier, type check | Passed                                                                 |                                                  |
| Unit tests                   | 248 of 248 (206 before)                                                |                                                  |
| Server route tests           | 10 of 10 (8 before)                                                    | Built server with a placeholder Supabase address |
| Database tests               | 426 of 426 (336 before)                                                | **Plain PostgreSQL 16 with a Supabase shim**     |
| Rollback scripts, new files  | Passed: earlier database tests pass after them; migrations apply again | Plain PostgreSQL 16                              |
| Production build             | Passed                                                                 |                                                  |
| `pnpm audit`                 | No known vulnerabilities                                               |                                                  |
| Workload read time           | Measured, see [PERFORMANCE.md](PERFORMANCE.md#workload-read)           | Local PostgreSQL 16, synthetic data              |
| Browser tests                | **Not run.** Two new ones are written and only listed by Playwright    | Real Supabase could not be started here          |
| Visual check                 | **Not done**                                                           |                                                  |

New tests: milestone integration (unit; database 34), availability rules and overview deadlines (unit), team
availability (database 29), attachment checks (unit; database 27), the new route's refusals (server).

Not covered by any run: how the new screens look and behave, live updates, uploading through real Storage, and the
server check against a real stored file.

## Earlier rounds on 4 December

Up to commit `109d753`, with the results of that time: 69 of 69 browser tests and 22 of 22 on the development server,
against a temporary stand-in for Supabase; 206 unit and 336 database tests. One earlier full browser run had one failure
in the follower-notice test, which then passed repeatedly. Those browser results say nothing about the newest changes.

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
- Any migration after the first seven on PostgreSQL 17 or real Supabase by these tests. The owner reports that those up
  to `20261204132000` are applied to the hosted project; the four newer ones are not
- Real Supabase Auth (confirmation and reset emails, real session expiry), data API, Storage and Realtime
- Live database change events from real Supabase; only the stand-in's imitation was exercised
- `pnpm test:db` and `pnpm db:types` through the Supabase CLI; database types were updated by hand
- The GitHub Actions workflow, which has never run
- Google sign-in with this version, GitHub sign-in, Resend delivery, the scheduled jobs, Vercel
- The timeline on a project with hundreds of dated tasks
- Time reports, templates, follower notices and workload with large amounts of data
- The new migrations against a copy of your real data
- Safari, Firefox and physical touch devices (touch was exercised only as emulated input in Chrome)
- A formal accessibility audit, a penetration test and load testing

Treat the first CI run and the production checks in [MANUAL_TASKS.md](MANUAL_TASKS.md) as required steps.

## Readiness

| Purpose            | Assessment                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Local development  | Ready                                                                                      |
| Production testing | After the browser tests pass and the four new migrations are applied                       |
| Public demo        | Not yet: needs a passing CI run, the dashboard checks, production checks and your own SMTP |
| Portfolio          | Not yet: same as above, then screenshots. State that Vercel's free plan is non-commercial  |
