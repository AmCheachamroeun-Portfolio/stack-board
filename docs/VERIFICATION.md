# Verification report

Last run: 3 December 2026, in a Linux cloud workspace.

## Results

| Check                    | Result                               | Environment                                                                                                                                  |
| ------------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint, Prettier         | Passed                               |                                                                                                                                              |
| Type check               | Passed                               |                                                                                                                                              |
| Unit tests               | 100 of 100                           |                                                                                                                                              |
| Server route tests       | 8 of 8                               | Built server with a placeholder Supabase address                                                                                             |
| Database tests           | 117 of 117                           | **Plain PostgreSQL 16 with a Supabase shim**                                                                                                 |
| Browser tests            | 40 of 40                             | Production build, Chrome, against a **temporary stand-in for Supabase**                                                                      |
| Board tests, dev server  | 9 of 9                               | `pnpm test:e2e:dev`, same stand-in                                                                                                           |
| Production build         | Passed                               | Warns that one bundle exceeds 500 kB                                                                                                         |
| Content Security Policy  | No violations                        | Main screens of the production build, locally                                                                                                |
| Account repair           | Passed                               | Deleted a test account's profile and preferences, then all its memberships, in the local database; reloading rebuilt them without duplicates |
| Rollback scripts         | Passed                               | Schema returned to that of the first seven migrations; 51 original tests passed; the four applied again                                      |
| Performance measurements | See [PERFORMANCE.md](PERFORMANCE.md) | Local only                                                                                                                                   |
| `pnpm audit`             | 21 advisories                        | Build tooling only; see [SECURITY.md](SECURITY.md#dependencies)                                                                              |

Database tests by file: security 51, account recovery 19, card refresh 10, hardening 7, features 30.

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
- Safari, Firefox and physical touch devices
- A formal accessibility audit, a penetration test and load testing

Treat the first CI run and the production checks in [MANUAL_TASKS.md](MANUAL_TASKS.md) as required steps.

## Readiness

| Purpose            | Assessment                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Local development  | Ready                                                                                      |
| Production testing | Ready once you have backed up and applied the migrations                                   |
| Public demo        | Not yet: needs a passing CI run, the dashboard checks, production checks and your own SMTP |
| Portfolio          | Not yet: same as above, then screenshots. State that Vercel's free plan is non-commercial  |
