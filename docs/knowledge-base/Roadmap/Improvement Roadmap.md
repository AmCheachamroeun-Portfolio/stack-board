# Improvement Roadmap

## First: prove what exists

1. Apply the four waiting migrations, run CI on real Supabase, verify production.
2. Measure production speed; look at the slowest queries.
3. Regenerate database types; delete unused components.

## Continuation plan

In this order. Each step is built, tested and checked before the next. Every database change is a new migration with
row level security, tests and a recovery note, applied to the cloud only by the owner.

| Step | Work                                                                                                             | Database change                                               | Decide first                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1    | GitHub links on tasks: paste a repository, issue, pull request, commit or branch address; a Development section  | New links table                                               | Nothing; no GitHub permission is needed for pasted links           |
| 2    | Time tracking: one running timer per person enforced by the database, manual entries, totals against estimates   | New time entries table and functions; times set by the server | Who may edit other people's entries                                |
| 3    | Workload view: open work per person by week, from assignees, dates and estimates                                 | Probably none                                                 | Hours or points as the unit                                        |
| 4    | More bulk actions: labels and dates, also from the list view                                                     | Extend `bulk_update_tasks`                                    |                                                                    |
| 5    | Custom fields: text, number, date, checkbox, choices, link; typed columns, not free-form JSON                    | New tables                                                    | Field limit per project                                            |
| 6    | Daily-use touches: move a task to another project without losing its data, recently opened tasks, more shortcuts | A move function                                               | What happens to labels and columns that do not exist in the target |
| 7    | Simple automation, such as "when moved to Done, do something"                                                    | Rules table and triggers                                      | Only after the above is stable                                     |
| 8    | Interface polish and an accessibility audit; Safari, Firefox and phones                                          | None                                                          |                                                                    |

## Later

- GitHub App that reads status from GitHub (needs manual setup and repository permission).
- Timeline milestones and task templates.
- English and Khmer.
- Installable web app.
- Error tracking on a free plan.
- Paging or archiving rules for very large boards.

## Not planned

Offline editing and extra infrastructure, unless real use calls for it.

Related: [IMPROVEMENTS](../../IMPROVEMENTS.md#deferred-and-why) · [[Roadmap/Current Status|Current Status]]
