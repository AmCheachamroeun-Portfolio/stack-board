# System

Portfolio diagrams use the actual Nuxt, Nitro, Supabase and Vercel topology. See the [diagram exports and editable sources](../../../projects/stack-board/README.md) and [Graphify snapshot notes](Graphify%20Snapshot.md).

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

## Dependency graph

The expansion from `5dea0ec` scanned 360 code files and produced a clustered graph with 1,144 nodes, 1,413
links and 225 communities. The source-only copy excluded environment files, Git metadata, documentation,
the plain HTML shell and database test files.
The report, JSON graph and interactive HTML are in `graphify-out/`. The graph is ignored by Git.

- Project screens share the project context and board cache. Cross-project moves invalidate both projects and the
  related task, approval, reminder, time and planning queries.
- Workload builds on `get_workload` and the shared calculator. Workload, Overview and Home use the same rules.
- Task templates use their existing RPC and shared helpers. Workspace project templates use a separate snapshot
  table and create new project, task and field IDs.
- The task panel and swimlanes use existing task actions and board synchronization. Description history follows
  saved task changes and retains the project context in which each snapshot was recorded.
- Notes, internal request forms, time pagination, and workspace exports have separate read paths under existing project access rules.
- The portfolio aggregates task, approval, milestone, sprint, activity and time data from projects the current
  account can open. Goals link task and milestone records and exclude moved or archived links from live progress.
- The audit log is independent of task activity. Project muting operates at notification insert time, while
  private search history belongs to the workspace/account pair.
- The app shell owns the notification subscription. Project views own their private board channels.
- The graph has limited coverage for template-only Vue files and Nuxt auto-imports. Read those source dependencies
  directly when reviewing a change.

For a local refresh, run `graphify extract . --no-cluster` on a source-only copy and run
`graphify cluster-only . --no-label --graph <raw-source-graph>` with the raw graph as input and an empty
cluster output path.
