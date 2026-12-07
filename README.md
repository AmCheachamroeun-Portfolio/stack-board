<p>
  <img src="public/favicon.svg" width="56" height="56" alt="StackBoard logo" />
</p>

# StackBoard

StackBoard is a project management app for small teams. You put work on boards, drag it as it moves forward, and
everyone looking at the same project sees the change without refreshing.

Technically: a Nuxt 4 single-page app backed by Supabase (PostgreSQL, Auth, Storage and Realtime), with a few Nitro
server routes for the jobs that must not run in a browser.

> **Verification status.** The feature-expansion changes received static source review. Tests, runtime checks, builds,
> linting, type checking, and benchmarks were deferred to the next round. See the
> [feature status](docs/knowledge-base/Roadmap/Current%20Status.md#expansion-from-5dea0ec) and
> [migration ledger](docs/DEPLOYMENT.md#updating-the-hosted-database).

## Features

| Area           | What you can do                                                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts       | Email and password sign-up, email verification, password reset, optional Google and GitHub sign-in, profile photo, account deletion                                                     |
| Workspaces     | A personal workspace for everyone, team workspaces, invitations, four roles (Owner, Admin, Member, Viewer), ownership transfer, an admin audit log, archive and delete                  |
| Projects       | Task keys such as `WEB-012`, favourites, duplicate, archive, restore, delete, workspace-wide or restricted visibility                                                                   |
| Board          | Custom columns, optional swimlanes, work-in-progress limits, touch drag and drop, and keyboard moves                                                                                    |
| Tasks          | Task types, rich-text descriptions with version history, focus mode, subtasks, reorderable checklists, blocking and related task links, bookmarks, attachments, and activity            |
| Views          | Overview, Board, List, Table, Calendar, Timeline, Milestones, project notes and files, internal task request forms, and paginated personal task planning                                |
| Planning       | Backlog, sprints, story points, epics, burndown, burnup, velocity, retrospectives, milestones, project goals, a workspace portfolio, and workload against capacity                      |
| Time           | One running timer per person, manual entries, paginated personal time reports, weekly CSV export, and tracked time against estimates                                                    |
| Development    | Paste links to GitHub issues, pull requests, commits, branches and releases onto tasks; list a project's repositories                                                                   |
| Collaboration  | Live updates, who-is-here presence, threaded comments, `@` mentions, following tasks, notification inbox, project mutes, optional email                                                 |
| Reuse          | Project templates, task templates, checklist templates, saved views, completion-triggered recurrence, task CSV with custom fields, workspace CSV and JSON exports, and archive recovery |
| Everyday tools | Command palette (`⌘K` / `Ctrl+K`), search, dashboards and analytics from real data, light and dark themes, comfortable and compact density, phone-friendly layout                       |

### Keyboard shortcuts

| Keys                      | Action                                                                         |
| ------------------------- | ------------------------------------------------------------------------------ |
| `⌘K` / `Ctrl+K`, or `/`   | Command palette                                                                |
| `g` then `h` `m` `i` `p`  | Go to Home, My Tasks, Inbox, Projects                                          |
| `c`                       | New task (inside a project)                                                    |
| `[`                       | Collapse or expand the sidebar                                                 |
| `Alt+Shift+Arrow` on card | Move the focused card within or across lanes                                   |
| `Alt+Shift+Arrow` on bar  | Timeline: left or right moves a task by a day; up or down changes its due date |

## Stack

| Layer   | Choice                                                                                         |
| ------- | ---------------------------------------------------------------------------------------------- |
| App     | Nuxt 4, Vue 3 Composition API, strict TypeScript                                               |
| UI      | Tailwind CSS 4, shadcn-vue style components on Reka UI, Lucide icons, Geist font               |
| State   | TanStack Vue Query (server data), Pinia (interface preferences), VueUse                        |
| Editing | Tiptap, vue-draggable-plus (SortableJS), TanStack Table, FullCalendar (free plugins), Chart.js |
| Server  | Nitro routes, Zod validation                                                                   |
| Backend | Supabase: PostgreSQL with row level security, Auth, Storage, Realtime                          |
| Quality | ESLint, Prettier, Vitest, Nuxt Test Utils, Playwright, pgTAP, GitHub Actions, Dependabot       |
| Hosting | Vercel and Supabase                                                                            |

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI[Nuxt single-page app]
  end
  subgraph Vercel
    API[Nitro server routes]
  end
  subgraph Supabase
    AUTH[Auth]
    DB[(PostgreSQL + RLS)]
    FILES[Storage]
    LIVE[Realtime]
  end
  UI -->|sign in| AUTH
  UI -->|queries and functions| DB
  UI -->|private files| FILES
  UI <-->|live changes, presence| LIVE
  UI -->|invite, delete account| API
  API --> DB
  API -.optional.-> MAIL[Resend email]
```

The database is the gatekeeper. Hiding a button in the interface is a convenience; the rules that stop someone from
reading or changing data live in PostgreSQL. See [docs/SECURITY.md](docs/SECURITY.md).

## Quick start

You need Node.js 22.22.3+ (or 24.15+), pnpm 10 and Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:start     # starts local Supabase and prints the URL and keys
# put those values into .env
pnpm db:reset     # creates the tables and sample data
pnpm dev          # http://localhost:3000
```

Sample accounts (local only, password `stackboard-dev`): `maya@example.com` (Owner), `dara@example.com` (Admin),
`sam@example.com` (Member), `lena@example.com` (Viewer). Full instructions: [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md).

## Environment variables

| Variable                   | Visible to browser | Needed                                               |
| -------------------------- | ------------------ | ---------------------------------------------------- |
| `NUXT_PUBLIC_SUPABASE_URL` | Yes                | Always                                               |
| `NUXT_PUBLIC_SUPABASE_KEY` | Yes                | Always (publishable or anon key)                     |
| `NUXT_PUBLIC_APP_URL`      | Yes                | Always in production                                 |
| `NUXT_SUPABASE_SECRET_KEY` | **No**             | Account deletion and scheduled maintenance           |
| `NUXT_CRON_SECRET`         | **No**             | Scheduled maintenance (on Vercel also `CRON_SECRET`) |
| `NUXT_RESEND_API_KEY`      | **No**             | Optional email                                       |
| `NUXT_EMAIL_FROM`          | **No**             | Optional email                                       |

Without the optional values the app still works: invitation links are copied by hand, and features that need a
missing key say so instead of pretending.

## Scripts

| Command                 | Purpose                                                |
| ----------------------- | ------------------------------------------------------ |
| `pnpm dev`              | Development server                                     |
| `pnpm build`            | Production build                                       |
| `pnpm preview`          | Serve the production build                             |
| `pnpm lint`             | ESLint                                                 |
| `pnpm format:check`     | Prettier                                               |
| `pnpm typecheck`        | TypeScript and Vue type checks                         |
| `pnpm test`             | Unit tests                                             |
| `pnpm test:integration` | Server route tests                                     |
| `pnpm test:db`          | Database security tests (local Supabase)               |
| `pnpm test:db:plain`    | The same tests on a plain PostgreSQL server with pgTAP |
| `pnpm test:e2e`         | Browser tests (needs a seeded stack and a build)       |
| `pnpm db:types`         | Regenerate database types after a schema change        |

Hosted databases are targeted only with `--remote`, for example `pnpm exec supabase db push --remote --dry-run`.

## Documentation

| Document                                            | Contents                                              |
| --------------------------------------------------- | ----------------------------------------------------- |
| [Architecture](docs/ARCHITECTURE.md)                | Structure, data flow, sign-in, live updates, dragging |
| [Database](docs/DATABASE.md)                        | Tables, relationships, functions, migrations          |
| [Security](docs/SECURITY.md)                        | Roles, permissions and how each risk is handled       |
| [Local setup](docs/LOCAL_SETUP.md)                  | Running it on your machine                            |
| [Deployment](docs/DEPLOYMENT.md)                    | Supabase and Vercel, free-tier limits                 |
| [Testing](docs/TESTING.md)                          | Test layers and CI                                    |
| [Verification](docs/VERIFICATION.md)                | What has actually been run, and what has not          |
| [Performance](docs/PERFORMANCE.md)                  | Measurements before and after                         |
| [Audit](docs/AUDIT.md)                              | Findings by severity                                  |
| [Improvements](docs/IMPROVEMENTS.md)                | What changed, what was deferred                       |
| [Knowledge base](docs/knowledge-base/StackBoard.md) | Linked notes for Obsidian                             |
| [Design system](docs/DESIGN_SYSTEM.md)              | Logo, colours, glass surfaces, accessibility          |
| [Manual tasks](docs/MANUAL_TASKS.md)                | Steps only you can do (accounts, keys, dashboards)    |

The [portfolio package](projects/stack-board/README.md) contains the Studio North media, technical diagrams and current verification report.

## Known limitations

- The latest work is not verified on a real Supabase stack or on the live site.
- GitHub links are addresses you paste. Nothing is read from GitHub, so a link does not show whether a pull request was
  merged.
- Time can be edited only by the person who logged it; project managers can delete it. There is no approval or billing.
- No custom fields, moving tasks between projects, reminders, approvals, automation or installable app yet. See the
  [roadmap](<docs/knowledge-base/Roadmap/Improvement Roadmap.md>).
- The interface is English only. A Khmer-capable font fallback exists, but there is no translation layer.
- No offline mode and no error-tracking service.
- A board loads all of a project's unarchived tasks at once. This suits hundreds to a few thousand tasks per project.
- Two people editing the same description are not merged: the second save is refused and asks them to review.
- Request rate limits in server routes are per server instance. The durable limits live in the database.
- Upload content checks run in the browser; files are not scanned for malware.
- On the timeline, bars are dragged with a mouse or pen. On touch screens a swipe scrolls; change dates inside the task.
- Accessibility was designed for, but has not had a formal WCAG 2.2 AA audit.
