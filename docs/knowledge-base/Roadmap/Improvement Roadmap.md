# Improvement Roadmap

## First: prove what exists

1. Back up, apply the three pending migrations, verify on real Supabase and the live site
   ([MANUAL_TASKS](../../MANUAL_TASKS.md)).
2. Run the database and browser tests against a local Supabase (needs Docker) and regenerate the database types, which
   were edited by hand.

## Continuation plan

Done: milestones, project overview and status, workload and capacity. Next, in this order, one finished and tested
step at a time. Every database change is a new migration with row level security, tests and a rollback script, applied
to the cloud only by the owner.

| Step | Work                                                                                                   | Database change                     | Decide or watch                                                  |
| ---- | ------------------------------------------------------------------------------------------------------ | ----------------------------------- | ---------------------------------------------------------------- |
| 1    | Quick fix: say when a time list is cut off, with paging where it matters                               | Paging arguments for the time reads | Add a new function version; do not edit the applied migration    |
| 2    | Custom fields: definitions and typed values; creation, details, templates, list, table, filters, CSV   | Two tables, indexes, functions      | Required fields must not block old tasks; keep removed options   |
| 3    | Move a task to another project, with a preview of what changes                                         | One transactional move function     | Labels, columns, sprint, milestone, parent and field mapping     |
| 4    | More bulk actions with preview, results and undo                                                       | Extend bulk functions               | Which actions are all-or-nothing                                 |
| 5    | Reminders, using the existing notifications and one shared scheduled job                               | Reminder table                      | The hosted scheduler's frequency limits how exact times can be   |
| 6    | Approvals with history, optionally required before completing                                          | Approval tables, a trigger          | Rule when there are several reviewers                            |
| 7    | Recently viewed items, dashboard choices, workspace timeline, weekly summary, save project as template | Small additions                     | A template never copies comments, time, files or private details |
| 8    | Simple automation                                                                                      | Rules table, triggers               | Loop and permission protection; drop it if not reliable          |
| 9    | Installable app; English and Khmer                                                                     | A language preference               | Never cache private data; who reviews the Khmer wording          |
| 10   | Attachment checks on the server; speed on large projects; live-update reliability                      | Possibly none                       | Large test data only in a separate database                      |
| 11   | Interface polish, phones and tablets, accessibility review, Safari and Firefox                         | None                                | Claim only what was checked                                      |

Translation is cheaper if new screens stop adding fixed English text once step 9 is scheduled; consider setting up the
translation layer before step 7.

## Later

- GitHub App that reads status from GitHub, webhooks and automatic linking: optional, needs setup only the owner can do.
- Error tracking on a free plan.
- Paging or archiving rules for very large boards.

## Not planned

Offline editing and extra infrastructure, unless real use calls for it.

Related: [IMPROVEMENTS](../../IMPROVEMENTS.md#deferred-and-why) · [[Roadmap/Current Status|Current Status]]
