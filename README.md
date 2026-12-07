# StackBoard

StackBoard is a real-time project and task management workspace for small teams. Plan work in backlogs and sprints, move tasks across Kanban columns, and review delivery from a timeline, calendar, or workload view.

[Live application](https://stack-board.vercel.app/) · [Portfolio media](projects/stack-board/README.md) · [Verification results](projects/stack-board/VERIFICATION_REPORT.md)

![StackBoard cover showing the Atlas Kanban board](projects/stack-board/public/cover/stack-board-cover.webp)

## Features

- **Projects and planning** — Kanban with swimlanes, saved views, work-in-progress limits, timelines, milestones, sprints, dependencies, and project goals.
- **Task workflows** — Rich-text descriptions and history, checklists, custom fields, recurring tasks, reminders, approvals, bulk edits, and automation rules.
- **Collaboration** — Team workspaces with roles, restricted projects, live board updates, presence, threaded comments, mentions, notifications, and private attachments.
- **Reporting** — Workload against team capacity, project analytics, timers and manual time entries, weekly reports, and data exports.
- **Interface** — English and Khmer, responsive layouts, light and dark themes, keyboard controls, and an installable PWA with an offline shell.

Press `⌘K` or `Ctrl+K` for the command palette, `c` to create a task within a project, and `[` to toggle the sidebar. Use `Alt+Shift+Arrow` on a focused card to move it.

## Architecture and security

Nuxt 4 and Vue 3 render a TypeScript single-page app. TanStack Vue Query manages remote state, Pinia manages interface preferences, and Tailwind CSS and Reka UI provide the interface. Nitro serves server-side routes on Vercel, including private attachment verification and scheduled maintenance. Supabase provides PostgreSQL, Auth, Storage, and Realtime. Optional invitations and digests use Resend.

PostgreSQL row-level security and authorized RPCs enforce workspace and project access. Private Storage policies control attachment access, and authorized Realtime channels coordinate project updates. [System architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md)

## Run locally

Use Node.js 22.22.3 or newer on the 22.x line, or Node.js 24.15.0 or newer on the 24.x line. Use pnpm 10 and a Docker-compatible runtime.

```bash
pnpm install --frozen-lockfile
cp -n .env.example .env
pnpm db:start
```

Set `NUXT_PUBLIC_SUPABASE_URL` and `NUXT_PUBLIC_SUPABASE_KEY` in `.env` from the local Supabase output. Add `NUXT_SUPABASE_SECRET_KEY` and `NUXT_CRON_SECRET` when exercising privileged routes. The [environment template](.env.example) and [local setup guide](docs/LOCAL_SETUP.md) cover these settings and optional integrations.

```bash
pnpm db:reset  # Recreate the local database and seed demo data
pnpm dev
```

Open [StackBoard on localhost](http://localhost:3000). The seeded owner account is `maya@example.com` with the local-only password `stackboard-dev`. Use the [deployment guide](docs/DEPLOYMENT.md) for hosted configuration and migration order.

## Checks

| Command                                            | Purpose                                     |
| -------------------------------------------------- | ------------------------------------------- |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck` | ESLint, Prettier, and Vue/TypeScript checks |
| `pnpm test`                                        | Unit tests                                  |
| `pnpm test:integration`                            | Nitro integration tests                     |
| `pnpm test:db`                                     | pgTAP against local Supabase                |
| `pnpm test:db:plain`                               | pgTAP against disposable plain PostgreSQL   |
| `pnpm test:e2e`, `pnpm test:e2e:dev`               | Playwright against the seeded local app     |
| `pnpm build`                                       | Production build                            |
| `pnpm db:types`                                    | Refresh database types after schema changes |

See the [testing guide](docs/TESTING.md) for prerequisites and the [verification history](docs/VERIFICATION.md) for dated results.

## Project structure

| Path                         | Contents                                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `app/`, `server/`, `shared/` | Vue application, Nitro handlers, and shared types and utilities                                                  |
| `supabase/`                  | Configuration, migrations, rollback scripts, seed, and pgTAP tests                                               |
| `tests/`, `scripts/`         | Application tests and local test helpers                                                                         |
| `public/`                    | Application branding and PWA assets                                                                              |
| `docs/`                      | Setup, architecture, security, performance, and the [Obsidian knowledge base](docs/knowledge-base/StackBoard.md) |
| `projects/stack-board/`      | Portfolio content, retained media and diagrams, and delivery inventory                                           |

## Known limitations

Installed mode offers an offline shell. Task editing and synchronization need a connection. GitHub task links are manually recorded. Attachment checks validate ownership, type, and size. Malware scanning and a formal accessibility audit remain open. See [known issues](docs/knowledge-base/Roadmap/Known%20Issues.md) and the [hosted verification checklist](docs/MANUAL_TASKS.md) for more detail.

**Developer** — Am Cheachamroeun, Full-Stack Developer.
