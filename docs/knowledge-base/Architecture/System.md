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

Generated with Graphify 0.9.125, code only, on a copy without environment files: 290 files, 2,416 nodes, 4,072 links
(earlier on 4 December: 257, 2,072, 3,368; 3 December: 214, 1,752, 2,748). Local output is in `graphify-out/` (`graph.html` opens in a browser). It is not
committed to Git.

- **No import cycles**, by a second check that understands Nuxt auto-imports (189 app files, 1,005 imports).
- Most connected in the whole graph: the `tasks`, `projects`, `profiles` and `workspace_members` tables, the icon
  library and the query library.
- Most imported app files: `UiButton.vue`, `shared/types/models.ts`, `useDb.ts`, `features/projects/context.ts`,
  `shared/constants`, `UiInput.vue`, `shared/utils/tasks.ts`.
- New since 3 December: `features/queryKeys.ts` (every cache key), `features/time/`, and in `features/tasks/` the
  `development.ts`, `templates.ts` and `followers.ts` modules.
- New in the planning round: `features/projects/milestones.ts` and `overview.ts`, `features/workload/`, and the pure
  rules in `shared/utils/milestones.ts`, `overview.ts` and `workload.ts`. Workload reads through one function,
  `get_workload`.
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

To refresh: `pipx install graphifyy`, then in the project folder `graphify extract . --code-only` and
`graphify cluster-only . --no-label`.
