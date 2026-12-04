# Testing

## Layers

| Layer    | Tool                    | What it checks                                                                                                                                                                                                                                                                                                              | Command                 |
| -------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Unit     | Vitest                  | Ordering, permissions, dates, filtering, validation, safety helpers, recovery, card refresh, pending edits, draggable list items, timeline dates, CSV, saved views, burndown, query keys, GitHub addresses, durations, templates, notice wording, milestones, overview totals, workload rules, database call signatures     | `pnpm test`             |
| Server   | Vitest, Nuxt Test Utils | Route authentication, same-origin rule, cron secret, headers, no secrets in the page                                                                                                                                                                                                                                        | `pnpm test:integration` |
| Database | pgTAP                   | Workspace isolation, roles, invitations, ownership, files, integrity, account repair, card refresh, repeats, templates, import, development links, time tracking, task templates, followers, milestones, project status, capacity                                                                                           | `pnpm test:db`          |
| Browser  | Playwright              | Sign-in, invitations, live updates and reconnection, permissions, editing, dragging (also touch, filtered, sorted, limited), failed and concurrent moves, timeline, sprints, calendar, settings, account deletion, development links, timers, task templates, following, panel blur, milestones, project overview, workload | `pnpm test:e2e`         |

## Running the browser tests

They need a seeded local Supabase and a production build:

```bash
pnpm db:start && pnpm db:reset
pnpm build
pnpm exec playwright install chromium   # first time only
pnpm test:e2e
```

The board and timeline tests also run against the development server, because Vue renders differently there and a
drag-and-drop bug once appeared only in that mode:

```bash
pnpm test:e2e:dev     # starts `pnpm dev` itself
```

It needs the same local Supabase. `pnpm dev` reads `.env`, and an already running dev server is reused, so if yours
points at the hosted project, stop it and use the local values first.

Each test creates its own project. They also create accounts, so never point `E2E_BASE_URL` at production. To use an
already installed Chrome, set `PLAYWRIGHT_CHROMIUM_PATH`.

`tests/unit/rpcSignatures.test.ts` compares every database function the app calls with its definition in the
migrations. It catches a renamed function or parameter before it reaches a database as `PGRST202`; it cannot tell
whether a migration has been applied to a particular database.

## Continuous integration

Once moved to `.github/workflows/ci.yml` (see [MANUAL_TASKS.md](MANUAL_TASKS.md)), the workflow runs on pull requests
and on pushes to `main`:

1. **Lint, types, tests, build:** locked install, ESLint, Prettier, type check, unit and server tests, build.
2. **Migrations and row level security:** applies the migrations to local Supabase and runs pgTAP.
3. **End-to-end:** starts the whole local Supabase stack, builds, and runs Playwright. A report is kept if it fails.

No repository secrets are required.

## Verification status

See [VERIFICATION.md](VERIFICATION.md) for what was run, where, and what it does not prove.
