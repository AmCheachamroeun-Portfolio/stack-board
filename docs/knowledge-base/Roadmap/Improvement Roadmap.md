# Improvement Roadmap

See [[Roadmap/Current Status#Expansion from 5dea0ec|Expansion from 5dea0ec]] for the current implementation and
remaining feature scope. The notes below describe earlier planning.

## Next

Use the [feature-expansion status](Current%20Status.md#feature-expansion-from-b735b3d) for delivered work and
the remaining scope. Review the [migration ledger](../../DEPLOYMENT.md#updating-the-hosted-database) and reconcile
the hosted migration history before release. See the [manual checklist](../../MANUAL_TASKS.md) for staging setup.

## Historical continuation plan

The earlier A–F roadmap below records ideas beyond the later six-phase implementation prompt. Future work can
draw from these ideas after the current changes have been exercised.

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
