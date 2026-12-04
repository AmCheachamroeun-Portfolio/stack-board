# Verification report

Last run: 4 December 2026 (milestones, project overview and workload round, starting from commit `109d753`), in a Linux
cloud workspace. Nothing from this round is committed, deployed or applied to a hosted database.

## Results

| Check                          | Result                                                                           | Environment                                                             |
| ------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ESLint, Prettier, type check   | Passed                                                                           |                                                                         |
| Unit tests                     | 206 of 206 (168 before this round)                                               |                                                                         |
| Server route tests             | 8 of 8                                                                           | Built server with a placeholder Supabase address                        |
| Database tests                 | 336 of 336 (240 before)                                                          | **Plain PostgreSQL 16 with a Supabase shim**                            |
| Browser tests                  | 69 of 69 (64 before); see the note below                                         | Production build, Chrome, against a **temporary stand-in for Supabase** |
| Board and timeline, dev server | 22 of 22                                                                         | `pnpm test:e2e:dev`, same stand-in                                      |
| Production build               | Passed                                                                           |                                                                         |
| `pnpm audit`                   | No known vulnerabilities                                                         |                                                                         |
| Rollback scripts, new files    | Passed: schema and publication identical, migration applies again                | Plain PostgreSQL 16                                                     |
| Visual check                   | Milestones, overview and workload: light, dark and 390 px                        | Screenshots by eye: no page overflow, no console errors                 |
| Database read times            | Not measured for this round; earlier figures in [PERFORMANCE.md](PERFORMANCE.md) |                                                                         |

One earlier full browser run in this round had 67 passes and one failure, in the test where a task owner learns of a new
follower without reloading. That test then passed 8 times in 8, and the later full run passed. A timing race in the test
is the likely cause, but that is not proven.

## 4 December: what this round added to the tests

- Unit: milestone progress and ordering, overview totals, every rule of the workload calculation, and a check that each
  database function the app calls exists in the migrations with the same parameter names (the cause of `PGRST202`
  errors).
- Database: milestones (36), project status (22), capacity (38): who can read and write, limits, and what happens when
  someone leaves.
- Browser (five new): milestones, project overview and status, workload against capacity.

## 4 December: the feature round before it (to commit `109d753`)

GitHub links, time tracking, task templates and followers. 168 unit, 240 database and 64 browser tests passed. The
browser tests added covered development links and viewer access, timers across reloads and tabs, templates, followers
and blur behind floating panels.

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
  to `20261204121000` are applied to the hosted project; the three newer ones are not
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
| Production testing | Ready once you have backed up and applied the three new migrations                         |
| Public demo        | Not yet: needs a passing CI run, the dashboard checks, production checks and your own SMTP |
| Portfolio          | Not yet: same as above, then screenshots. State that Vercel's free plan is non-commercial  |
