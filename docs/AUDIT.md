# Audit results

December 2026. Method: reading the code and migrations, running every test layer, measuring database and browser
performance locally, a dependency graph of the codebase and a dependency vulnerability scan. The hosted project and the
live site were not accessed.

"Fixed" means changed in the code and checked locally. It does not mean deployed.

## Critical

| #   | Finding                                                                                                                                                                        | Status                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| C1  | `Cannot read properties of null (reading 'full_name')`: an account without a profile row crashed the app. Accounts that existed before the sign-up trigger never received one. | Fixed: database repair plus app recovery |

## High

| #   | Finding                                                                                                                            | Status                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| H1  | A person could point their avatar or workspace logo at another user's file; deleting the row then made the server remove that file | Fixed (migration `…120200`)                                         |
| H2  | Read policies ran a permission function once per row; a 500-task board took about half a second in the database                    | Fixed (migration `…120000`)                                         |
| H3  | When a session ended by itself, screens kept their loading placeholders forever                                                    | Fixed                                                               |
| H4  | Every edit reloaded the whole board                                                                                                | Fixed (migration `…120000`)                                         |
| H5  | The CI and Dependabot files are committed under `Claude outputs/`, so GitHub runs neither                                          | **Needs you** (two-file move; remote tools cannot write `.github/`) |
| H6  | A dragged card stayed behind in its old column while also appearing in the new one                                                 | Fixed on the second attempt                                         |
| H7  | A quick second move could jump back, and a failed save could leave a card in a column it was never saved to                        | Fixed                                                               |

H6: the first fix was reported as verified, but it had only been tested on the built app and still failed under
`pnpm dev`. See [Kanban duplicate cards](knowledge-base/Engineering/Kanban%20Duplicate%20Cards.md).

## Medium

| #   | Finding                                                                                           | Status                         |
| --- | ------------------------------------------------------------------------------------------------- | ------------------------------ |
| M1  | The Content Security Policy did not restrict where scripts may come from                          | Fixed (production builds)      |
| M2  | Calendar, table and editor code downloaded before it was needed                                   | Fixed                          |
| M3  | The deployment guide's `supabase db push` now targets the **local** database in the installed CLI | Fixed (`--remote` documented)  |
| M4  | The browser tests have only run against a stand-in for Supabase                                   | Open: first CI or Docker run   |
| M5  | Cloud requests of 1.1–1.3 s                                                                       | Open: re-measure after rollout |

M6 (3 December, second pass): notifications sent while the live connection was down did not appear until the tab was
refocused or another event arrived. **Fixed**: the inbox and unread count are re-read when the connection returns.

M7 (4 December): in built versions the glass panels had no blur outside Safari, because the build tool dropped the
standard `backdrop-filter` line when it came before the Safari one. **Fixed** by ordering the lines; a browser test
guards it.

## Low

| #   | Finding                                                                                                                           | Status                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| L1  | Upload type checks trusted the file's declared type                                                                               | Improved: contents checked in browser        |
| L2  | A missing project or task offered only "Try again"                                                                                | Fixed: link back                             |
| L3  | `pnpm db:types` used a deprecated flag and emptied the types file if it failed                                                    | Fixed                                        |
| L4  | `pnpm audit`: 21 advisories (18 high, 3 moderate) in `tar` and `minimatch`, used by build tooling. Neither is in the built server | Fixed with two scoped overrides (3 Dec)      |
| L5  | `UiPopover.vue` and `UiTooltip.vue` are not used anywhere                                                                         | Left in place; delete if not planned         |
| L6  | Server-route rate limits are per server instance                                                                                  | Accepted; durable limits are in the database |
| L7  | Any project viewer can send the "refresh" broadcast                                                                               | Accepted: it can only cause a refetch        |

## Security review: what was checked and found sound

- Row level security is on for every table in `public`; anonymous users have no table grants.
- Every `security definer` function sets an empty `search_path`; none in `public` is callable anonymously.
- Column grants stop clients setting ownership, position or completion fields.
- Invitation tokens are stored hashed, expire after 7 days, are tied to the invited address and are rate limited.
- The attachment upload policy binds the file path to workspace, project and task.
- Server routes require the same origin and a verified session.

This is a review by the developer's assistant, not a penetration test.

## Technical debt

- `shared/types/database.types.ts` was edited by hand for the new tables and functions. Regenerate it with
  `pnpm db:types` once you have Docker.
- Large files that would be worth splitting when next changed: `settings/account.vue`, `p/[projectId]/backlog.vue`,
  `features/tasks/mutations.ts`, `KanbanBoard.vue`, `TaskTable.vue` (each about 300–350 lines), and
  `p/[projectId]/timeline.vue` (about 490).
- Query keys are now built in one file, `app/features/queryKeys.ts` (4 December).
- Newer major versions exist for FullCalendar, TanStack Table, TypeScript, Vitest and `@types/node`. Not upgraded.

## Performance bottlenecks remaining

All unarchived tasks load with a board; analytics is computed on request. The start-up file over 500 kB was split on
3 December. See [PERFORMANCE.md](PERFORMANCE.md).

## Dependency graph

No import cycles were found. The most depended-on parts are the `tasks`, `projects`, `profiles` and
`workspace_members` tables, and in the app the button component, shared models and the database client. Details:
[knowledge base](knowledge-base/Architecture/System.md).

## Order of work

Followed: crash and stability, performance, security, interface, features, tests, documentation. What remains is in
[MANUAL_TASKS.md](MANUAL_TASKS.md) and the [roadmap](<knowledge-base/Roadmap/Improvement Roadmap.md>).
