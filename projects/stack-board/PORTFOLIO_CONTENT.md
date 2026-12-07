# StackBoard

**Modern Project Management & Team Collaboration Platform**

## Short description

StackBoard brings Kanban, sprint planning, timelines, team workload and time reporting into one real-time workspace for software and product teams.

## Full description

I built StackBoard for small software and product teams that need to see who owns work, what is blocked and whether the team has capacity for the next release. A team can prioritize backlog items, manage work on a shared board, schedule dependencies and milestones, and review the same tasks on a calendar, timeline or in a table. Project leads can review sprint history, planned versus logged effort and project health. Individual contributors can find assigned work, start timers and review weekly activity.

The application is a Nuxt and Vue SPA backed by Supabase. Vue Query caches server data and Pinia stores client UI state. Supabase Realtime carries project changes between authorized sessions. PostgreSQL functions handle operations that need to coordinate multiple records, such as moving a task and updating its order or sprint state. Workspace membership, project permissions, RLS and private attachment storage enforce access. Nitro handles server-side operations such as attachment verification and scheduled maintenance. The interface supports desktop and touch layouts, light and dark themes, and English and Khmer.

## My role

**Full-Stack Developer · Am Cheachamroeun**

I developed the Vue interface, Nitro routes, Postgres schema and migrations. I implemented authentication and permissions, realtime reconciliation and task movement. I built and refined the responsive UI, wrote tests, debugged cross-client and drag-and-drop behavior, and documented architecture, deployment and performance trade-offs.

## Technology stack

| Area             | Technologies                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| Frontend         | Nuxt 4, Vue 3, TypeScript, Vue Router                                                                 |
| Backend          | Nitro, PostgreSQL functions exposed through Supabase PostgREST, Zod                                   |
| Database         | Supabase PostgreSQL, SQL migrations, RLS, pg_cron where available                                     |
| Authentication   | Supabase Auth, email/password and configured Google or GitHub OAuth                                   |
| Storage          | Supabase Storage, private attachment bucket and signed URLs                                           |
| Realtime         | Supabase Realtime Postgres Changes, private Broadcast and Presence channels                           |
| State management | TanStack Vue Query for remote state, Pinia for client UI state                                        |
| UI components    | Tailwind CSS, Reka UI, Lucide, Tiptap, FullCalendar, TanStack Vue Table, Chart.js, Vue Draggable Plus |
| Testing          | Vitest, Nuxt Test Utils, Playwright and pgTAP                                                         |
| Deployment       | Vercel for Nuxt and Nitro, Supabase for backend infrastructure, Resend for optional email             |
| Tooling          | pnpm, ESLint, Prettier, Supabase CLI and Docker for local database verification                       |

## Key features

- **Project and task management** — Workspaces, project health, Kanban and swimlanes, list and table views, task types and priorities, custom fields, attachments, milestones and task relationships.
- **Agile planning** — Backlog, sprints, epics, sprint velocity and burn charts, project Timeline, Calendar and cross-project Roadmap.
- **Collaboration** — Realtime board updates, presence, comments and mentions, project notes, approvals, activity and notifications.
- **Productivity** — My Tasks, focus mode, personal time and weekly summary, reminders, recurring tasks, search and templates.
- **Analytics and reporting** — Workspace Portfolio, project throughput, task distributions, workload versus capacity, time reports and supported exports.
- **Workflow automation** — Project rules that react to task events and due dates, with recorded runs and recursion protection.
- **Security** — Workspace and project roles, restricted projects, RLS, authorization checks on privileged RPCs and verified private attachments.
- **Responsive design and localization** — Desktop and phone layouts, theme switching and English and Khmer UI and date and number formatting.

## Engineering highlights

- **Transactional writes.** PostgreSQL RPCs authorize the caller and coordinate multi-record changes. The Kanban move updates position and status under the database transaction and logs the change.
- **Realtime reconciliation.** The initiating client renders the change optimistically. Pending writes are scoped to a board. Peers receive project events and refresh affected cards or the board as needed. The query cache rejects stale results that race with newer local writes.
- **Scheduling.** Completing a recurring task can generate its next occurrence. The configurable rule has intervals, selected weekdays, pause, skip and end conditions. Database or maintenance jobs support deadline notifications, reminders and due-date automations.
- **Attachment verification.** The storage object is checked against its recorded uploader, type and size. The server verifies pending files before peers can download them. Storage policies protect access and failed or removed files are queued for cleanup.
- **Migration discipline and test layers.** Versioned migrations define schema changes, access policies and RPC contracts. Unit, Nitro, pgTAP and browser suites exercise separate layers. The [verification report](VERIFICATION_REPORT.md) gives counts and environment limits.
- **Bounded reads and rendering.** Targeted card reads, cursor-based time queries, capped board rendering and timeline windows limit work for large projects. [Performance notes](../../docs/PERFORMANCE.md) provide the historical measurement context.

## Technical challenges and solutions

| Challenge                                     | Implementation                                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate Kanban cards during drag-and-drop   | The drag library’s transient DOM order used to compete with Vue’s data-driven rendering. The board now uses stable draggable items and the saved move is reconciled through a project-scoped optimistic queue. [Incident note](../../docs/knowledge-base/Engineering/Kanban%20Duplicate%20Cards.md) |
| Recurrence migration signature mismatch       | The advanced recurrence migration’s grant and revoke statements now use the same argument list as the configured function, including both boolean arguments. The corrected migration applied to local Supabase.                                                                                     |
| Realtime reports going stale                  | Comparing a board’s newest task timestamp misses updates when the maximum stays unchanged, and project status can add activity without writing a task. Project-scoped invalidation refreshes analytics, sprint history and activity after relevant writes and updates.                              |
| Search including tasks from archived projects | Task search previously filtered archived tasks and listed only active project results, while its task join still included archived projects. The corrective migration filters the joined project and a pgTAP case exercises before and after archival.                                              |
| Consistent time tracking                      | A database constraint enforces a single active timer per user. Stopping and cross-project moves respect the caller’s task access, and paged time reads return separate totals.                                                                                                                      |
| Large project reads                           | The board batches targeted reads and can fall back to a complete refresh. Timelines window their visible rows and personal time history uses cursor paging.                                                                                                                                         |
| Secure attachment ownership                   | Database and Storage checks tie a path to project, task and uploader. Nitro checks the uploaded object before updating the verification state.                                                                                                                                                      |

## Verification and engineering evidence

The final local run passed **248 unit tests**, **10 Nitro integration tests**, **428 PostgreSQL assertions**, and **71 Chromium scenarios**. The disposable Supabase database applied **57 migrations**. The search correction had **one scoped rollback and reapply check**. TypeScript, ESLint, Prettier, the production build and the lockfile advisory audit passed. Earlier performance measurements are linked in the engineering notes. The portfolio pass used populated demonstration data and did not collect a new benchmark. [Verification details](VERIFICATION_REPORT.md)

## Project links

- [Live StackBoard application](https://stack-board.vercel.app/)
- [StackBoard GitHub repository](https://github.com/AmCheachamroeun-Portfolio/stack-board)
