# Improvement summary

December 2026. Status words used below:

- **Verified** — implemented and exercised by an automated test or a measurement, locally.
- **Needs manual testing** — implemented, but depends on something that was not available (real Supabase, providers).
- **Deferred** / **Future** — not built.

Nothing here is live until the migrations are applied and the code is deployed.

## 4 December: feature round

| Change                                                                                                                  | Status                        |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| GitHub links on tasks (repository, issue, pull request, commit, branch, release) and a project's repository list        | Verified against the stand-in |
| Time tracking: one running timer per person, manual entries, **My time**, task totals against estimates, project report | Verified against the stand-in |
| Task templates for a project or a whole workspace; create from one; save a task as one                                  | Verified against the stand-in |
| Following tasks, with two new notification settings and notices for due date, priority and archiving                    | Verified against the stand-in |
| Query keys defined in one place (`app/features/queryKeys.ts`)                                                           | Verified (unit tests)         |
| Glass blur was missing in Chrome in built versions, and worked only in Safari: fixed                                    | Verified (browser test)       |
| Time report bars print readable durations; sub-second entries read "<1m"                                                | Checked by screenshot         |

Two limits worth knowing: GitHub links are not read from GitHub, and task templates cannot hold custom field values
because custom fields do not exist yet.

## Stability

| Change                                                                            | Status                                                                 |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Missing profile, preferences or workspace is repaired once, without duplicates    | Verified                                                               |
| If repair fails: a message with **Try again** and **Sign out** instead of a crash | Verified                                                               |
| An ended session sends you to sign-in with a notice, and back afterwards          | Verified (signed out in another tab); real expiry needs manual testing |
| Missing project or task offers a way back                                         | Verified                                                               |
| A dragged card appears only in its new column, in development and when built      | Verified against the stand-in; check on real Supabase                  |
| Quick, failed and simultaneous moves end where the server has the card            | Verified against the stand-in; check on real Supabase                  |
| Keyboard focus stays on a card moved with the keyboard                            | Verified                                                               |

## Speed

See [PERFORMANCE.md](PERFORMANCE.md). Faster database reads, card-level refresh, less code downloaded.

## Security

| Change                                                                     | Status                       |
| -------------------------------------------------------------------------- | ---------------------------- |
| Avatar and logo paths limited to the owner's folder; cleanup checks it too | Verified (database tests)    |
| Content Security Policy with a per-request nonce for scripts               | Verified locally; check live |
| Uploaded file contents checked against their type (in the browser only)    | Verified (unit tests)        |

## Interface

- Cards show subtask progress (**Verified**).
- Dragging shows a dashed slot where the card will land and highlights the target column (checked by screenshot).

## New features

| Feature                                                                               | Status   |
| ------------------------------------------------------------------------------------- | -------- |
| Project templates: software development, bug tracking, personal, general team         | Verified |
| Saved views (your own filters, sorting and grouping per project)                      | Verified |
| CSV export; CSV import with per-row errors, 200 rows at a time, all or nothing        | Verified |
| Archived tasks list with restore (in project settings), next to the existing undo     | Verified |
| Repeating tasks: daily, weekly, monthly; the next one is created on completion        | Verified |
| Timeline: day, week and month zoom, drag and resize, keyboard moves, dependency lines | Verified |

Repeating tasks are time-zone aware, create each occurrence only once, and keep month-end dates from drifting.

## Already present before this round

Advanced filtering and workspace search, notification preferences, per-task activity history, open work per person in
analytics, archive with undo, duplicating tasks and projects, copying a task link, recent projects, project templates,
saved views and repeating tasks.

The timeline shows the tasks matching the current filters, grouped and sorted like the list. It marks today, overdue
tasks and dependencies whose dates clash, lists tasks without dates separately, and is read-only for viewers. It needs
no database change. Milestones are not part of it: they need a new column. It was verified against the stand-in
backend, not real Supabase, and its speed on very large projects was not measured.

## Deferred, and why

The 4 December request was larger than one round. The four items above were finished and tested; the rest was not
started. Order and open decisions are in the [roadmap](<knowledge-base/Roadmap/Improvement Roadmap.md>).

| Item                                                                            | Where it stands                                                                            |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Workload and capacity view                                                      | Not started. Analytics already counts open work per person                                 |
| Milestones, project overview with a health setting                              | Not started                                                                                |
| Custom fields, and defaults for them in task templates                          | Not started; the largest remaining data change                                             |
| Timeline and Calendar improvements                                              | Not started; the existing views are unchanged                                              |
| Moving a task to another project                                                | Not started. The new tables already follow a task if its project changes                   |
| More bulk actions                                                               | Not started. The table already changes status, priority, assignee and sprint, and archives |
| Reminders, approvals, automation rules                                          | Not started                                                                                |
| More notification and activity work                                             | Only the followed-task notices were added                                                  |
| Recently viewed tasks, dashboard customisation, search and command palette work | Not started. Recent projects already exist                                                 |
| Installable app, English and Khmer                                              | Not started                                                                                |
| Attachment hardening (server-side content checks)                               | Not started; checks still run in the browser                                               |
| Task panel, Kanban and project template refinements; wider interface polish     | Not started                                                                                |
| GitHub status sync, webhooks, automatic linking                                 | Evaluated: optional, and needs a GitHub App only you can create                            |

## Evaluated only

| Idea                | View                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------ |
| Automation rules    | Useful later; start with "when moved to X, do Y" as database triggers. High testing cost   |
| Installable web app | Cheap to add a manifest and icons; low risk                                                |
| Offline editing     | Expensive: needs conflict handling. Not recommended                                        |
| English and Khmer   | Worth doing for a portfolio from Cambodia; requires moving all text into translation files |
| Integrations        | Add one at a time, with GitHub first                                                       |
| Advanced reporting  | Wait for real usage data                                                                   |
