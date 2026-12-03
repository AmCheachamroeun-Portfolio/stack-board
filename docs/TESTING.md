# Testing

## Layers

| Layer    | Tool                    | What it checks                                                                                                                 | Command                 |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| Unit     | Vitest                  | Ordering, permissions, dates, filtering, validation, safety helpers, burndown, rate limit                                      | `pnpm test`             |
| Server   | Vitest, Nuxt Test Utils | Route authentication, same-origin rule, cron secret, headers, no secrets in the page                                           | `pnpm test:integration` |
| Database | pgTAP                   | Isolation between workspaces, roles, restricted projects, invitations, ownership, files, integrity                             | `pnpm test:db`          |
| Browser  | Playwright              | Sign-in, registration, invitations, mentions, live updates, permissions, editing, dragging, files, search, theme, phone layout | `pnpm test:e2e`         |

## Running the browser tests

They need a seeded local Supabase and a production build:

```bash
pnpm db:start && pnpm db:reset
pnpm build
pnpm exec playwright install chromium   # first time only
pnpm test:e2e
```

Each test creates its own project. They also create accounts, so never point `E2E_BASE_URL` at production. To use an
already installed Chrome, set `PLAYWRIGHT_CHROMIUM_PATH`.

## Continuous integration

`.github/workflows/ci.yml` runs on pull requests and on pushes to `main`:

1. **Lint, types, tests, build:** locked install, ESLint, Prettier, type check, unit and server tests, build.
2. **Migrations and row level security:** applies the migrations to local Supabase and runs pgTAP.
3. **End-to-end:** starts the whole local Supabase stack, builds, and runs Playwright. A report is kept if it fails.

No repository secrets are required.

## Verification status

Results of the last run, 3 December 2026, in a Linux cloud workspace.

| Check              | Result   | Environment                                          |
| ------------------ | -------- | ---------------------------------------------------- |
| Prettier, ESLint   | Passed   |                                                      |
| Type check         | Passed   |                                                      |
| Unit tests         | 54 of 54 |                                                      |
| Server route tests | 8 of 8   | Built server with a placeholder Supabase address     |
| Database tests     | 51 of 51 | **Plain PostgreSQL 16 with a Supabase shim**         |
| Browser tests      | 16 of 16 | Chrome against a **temporary stand-in for Supabase** |
| Production build   | Passed   | Warns that one bundle exceeds 500 kB                 |

### What that does and does not prove

Docker images could not be downloaded in that workspace, so real Supabase was not available. The stand-in ran the real
migrations on PostgreSQL and imitated Auth, the data API, Storage and the Realtime broadcast and presence protocol. It
is not part of this repository.

**Not verified:**

- The real Supabase data API, Auth (including email confirmation and reset links), Storage and Realtime
- Live database change events (Postgres Changes); only broadcast refresh was exercised
- `pnpm test:db` through the Supabase CLI
- The GitHub Actions workflow, which has never run
- Google and GitHub sign-in, Resend email, the `pg_cron` job, Vercel deployment and Vercel cron
- Safari, Firefox and physical touch devices
- A formal accessibility audit and any load testing

Treat the first run against real Supabase as a required step, not a formality.
