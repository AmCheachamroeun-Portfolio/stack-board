# Improvement Roadmap

## First: prove what exists

1. Back up, apply the pending migrations, verify on real Supabase and the live site
   ([MANUAL_TASKS](../../MANUAL_TASKS.md)).
2. Run CI on real Supabase.
3. Regenerate database types (they were edited by hand); delete unused components.

## Continuation plan

In this order. Each step is built, tested and checked before the next. Every database change is a new migration with
row level security, tests and a recovery note, applied to the cloud only by the owner.

| Step | Work                                                                                                                                  | Database change                                   | Decide first                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------- |
| 1    | Milestones, then a project overview with a health setting someone chooses                                                             | Milestones table, a task column, a project column | Names of the health values                         |
| 2    | Workload and capacity by week, from assignees, dates and estimates                                                                    | Probably one capacity setting per person          | Hours or points; default weekly capacity           |
| 3    | Custom fields (text, number, date, checkbox, choice, link) with template defaults; filters, table and CSV                             | New tables, typed columns                         | Fields per project                                 |
| 4    | Timeline and Calendar improvements, including milestones                                                                              | Uses step 1                                       | Which Calendar actions matter most                 |
| 5    | Move a task to another project keeping comments, time, links and followers                                                            | A move function                                   | What happens to labels, columns, sprint and parent |
| 6    | More bulk actions (labels, dates), also from the list view                                                                            | Extend `bulk_update_tasks`                        |                                                    |
| 7    | Reminders and approvals, then notification and activity refinements                                                                   | New tables; one shared scheduled job              | How exact reminder times must be; who may approve  |
| 8    | Recently viewed tasks, dashboard choices, search and command palette                                                                  | Small additions                                   |                                                    |
| 9    | Simple automation, such as "when moved to Done, do something"                                                                         | Rules table and triggers                          | Only after the steps above are stable              |
| 10   | Installable web app (never caching private data; cleared on sign-out)                                                                 | None                                              |                                                    |
| 11   | English and Khmer                                                                                                                     | A language preference                             | Who reviews the Khmer wording                      |
| 12   | Attachment checks on the server; task panel, Kanban and project template refinements; accessibility audit; Safari, Firefox and phones | Possibly none                                     |                                                    |

## Later

- GitHub App that reads status from GitHub, webhooks and automatic linking: optional, needs setup only the owner can do.
- Error tracking on a free plan.
- Paging or archiving rules for very large boards.

## Not planned

Offline editing and extra infrastructure, unless real use calls for it.

Related: [IMPROVEMENTS](../../IMPROVEMENTS.md#deferred-and-why) · [[Roadmap/Current Status|Current Status]]
