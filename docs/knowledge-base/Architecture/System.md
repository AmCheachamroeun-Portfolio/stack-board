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

Graphify 0.9.125 mapped 390 code files, 3,344 nodes, 6,047 links and 229 communities. The code-only source copy
excluded environment files, Git metadata and documentation. The report, JSON graph and interactive HTML are in the
ignored `graphify-out/` directory.

- Project screens share the project context and board cache. Cross-project moves invalidate both projects and the
  related task, approval, reminder, time and planning queries.
- Workload builds on `get_workload` and the shared calculator. Workload, Overview and Home use the same rules.
- Task templates use their existing RPC and shared helpers. Workspace project templates use a separate snapshot
  table and create new project, task and field IDs.
- The app shell owns the notification subscription. Project views own their private board channels.
- The graph has limited coverage for template-only Vue files and Nuxt auto-imports. Read those source dependencies
  directly when reviewing a change.

For a local refresh, install `graphifyy[sql]` in an isolated environment. Run `graphify extract . --code-only`
and `graphify cluster-only . --no-label` on a source-only copy.
