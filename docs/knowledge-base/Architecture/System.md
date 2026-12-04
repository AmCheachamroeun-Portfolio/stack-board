# System

The browser talks to Supabase directly for almost everything; the database decides what each person may see.
A few server routes handle jobs that need a secret.

- [[Architecture/Frontend|Frontend]] · [[Architecture/Backend|Backend]] · [[Architecture/Database Architecture|Database Architecture]]
- Reference: [ARCHITECTURE](../../ARCHITECTURE.md)

## Parts

| Part                 | Where                            |
| -------------------- | -------------------------------- |
| Pages and components | `app/pages`, `app/components`    |
| Data access          | `app/features/<domain>`          |
| Shared pure logic    | `shared/utils`, `shared/schemas` |
| Server routes        | `server/api`, `server/plugins`   |
| Schema and rules     | `supabase/migrations`            |
| Tests                | `tests/`, `supabase/tests`       |

External services: Supabase (database, auth, storage, realtime), Vercel (hosting and daily cron), Google sign-in,
optional GitHub sign-in, optional Resend email.

## Dependency graph (4 December 2026)

Generated with Graphify 0.9.125, code only, on a copy without environment files or `docs/`: 311 files, 2,586 nodes,
4,524 links, no import cycles reported (previous round: 290, 2,416, 4,072). Local output is in `graphify-out/`
(`graph.html` opens in a browser). It is not committed to Git.

- Most imported app files include `UiButton.vue`, `shared/types/models.ts`, `useDb.ts`,
  `features/projects/context.ts`, `shared/constants`, `UiInput.vue` and `shared/utils/tasks.ts` (earlier count).
- Newest modules: `features/workload/realtime.ts`, `server/utils/attachments.ts`, `components/workload/AvailabilityView.vue`
  and the three `components/projects/Overview*.vue` panels. Workload reads through one function, `get_workload`.
- Coupling to watch: board screens depend on the project context; changes there reach every view.
- Timeline: `pages/p/[projectId]/timeline.vue` depends on the project context, `features/tasks/board.ts`
  (dependency pairs) and `shared/utils/timeline.ts`; `features/tasks/sync.ts` refreshes the pairs. At about 590 lines
  it is the largest screen file: split the chart from the dragging before adding to it.
- Unused: `UiPopover.vue`, `UiTooltip.vue`. The second check also lists `stores/ui.ts`, wrongly: it does not follow
  auto-imported stores.
- Largest files: `database.types.ts` (types), `timeline.vue`, `overview.vue`, `features/tasks/mutations.ts`,
  `KanbanBoard.vue`, `settings/account.vue`.
- Limit: the graph tool finds no symbols in many template-only `.vue` files and does not follow Nuxt's automatically
  imported components, so the second check covers imports.

To refresh: `pipx install "graphifyy[sql]"` (without the `sql` extra the database files are left out), then in the
project folder `graphify extract . --code-only` and `graphify cluster-only . --no-label`.
