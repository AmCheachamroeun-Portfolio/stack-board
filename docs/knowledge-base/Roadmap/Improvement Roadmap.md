# Improvement Roadmap

## First: prove what exists

1. Run the browser tests against a local Supabase (needs Docker) or in CI, and regenerate the database types, which are
   edited by hand.
2. Back up, apply the four pending migrations, deploy, and check on real Supabase and the live site
   ([MANUAL_TASKS](../../MANUAL_TASKS.md)).

## Continuation plan

Done: milestones and their integration, project overview and status, workload with team availability, server-side
attachment checks. Next, one finished and tested step at a time. Every database change is a new migration with row
level security, tests and a rollback script, applied to the cloud only by the owner.

| Milestone | Work                                                                                                                                          | Decide or watch                                                                          |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| B         | Custom fields, task types, moving tasks between projects, more bulk actions, reminders, approvals, task relationships, description history    | Mapping on a move (including milestones); rule with several reviewers; start with fields |
| C         | Recently viewed, dashboard choices, workspace timeline, weekly summary, own project templates, workspace export                               | A template never copies comments, time, files or private details                         |
| D         | Swimlanes, simple automation, installable app, English and Khmer                                                                              | Loop and permission protection; never cache private data; who reviews the Khmer          |
| E         | Time tracking (say when lists are cut off), live-update and notification reliability, generated database types, pnpm settings, large projects | Large test data only in a separate database                                              |
| F         | Interface polish, phones, accessibility, Safari and Firefox, tests against real Supabase                                                      | Claim only what was checked                                                              |

Translation is cheaper if new screens stop adding fixed English text once it is scheduled.

## Later

- GitHub App that reads status from GitHub, webhooks and automatic linking: optional, needs setup only the owner can do.
- Error tracking on a free plan.
- Paging or archiving rules for very large boards.

## Not planned

Offline editing and extra infrastructure, unless real use calls for it.

Related: [IMPROVEMENTS](../../IMPROVEMENTS.md#deferred-and-why) · [[Roadmap/Current Status|Current Status]]
