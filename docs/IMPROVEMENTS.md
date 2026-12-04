# Improvement summary

December 2026. Status words used below:

- **Verified** — implemented and exercised by an automated test or a measurement, locally.
- **Needs manual testing** — implemented, but depends on something that was not available (real Supabase, providers).
- **Deferred** / **Future** — not built.

Nothing here is live until the migrations are applied and the code is deployed.

## 4 December: Milestone A round

| Change                                                                                                            | Status                                        |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Milestones in quick add, new-task form, bulk actions, table column, sort, group, saved views                      | Improved; unit and type checks, needs browser |
| Milestones on CSV import, project duplication, repeating tasks, task templates                                    | Improved; database tests                      |
| Team availability: holidays, own leave and unavailability, month view                                             | New; unit and database tests, needs browser   |
| Live workload updates; over-capacity warning; unestimated list; logged against estimate; folded filters on phones | New; needs browser and real Realtime          |
| Status on project lists; deadlines, workload, estimate comparison, running timers, GitHub links on the overview   | New; needs browser                            |
| Attachments checked on the server; stricter storage rules; progress, cancel, "not checked" state                  | New; unit, server and database tests          |
| Workload read adds time only for returned tasks                                                                   | Verified (measured)                           |

Existing features were extended, not rebuilt. No dependency was added.

## 4 December: planning round

| Change                                                                                                               | Status                        |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Milestones: create, assign, add tasks, complete, archive; progress; timeline and calendar markers; filter            | Verified against the stand-in |
| Project overview: a status a project manager sets, next to progress counted from tasks, with dates, people, activity | Verified against the stand-in |
| Workload and capacity: hours available against work assigned, by day or week, for a workspace or a project           | Verified against the stand-in |
| A test that every database call matches a function in the migrations                                                 | Verified (unit test)          |

All three need new migrations that are not applied to the hosted database.

Limits worth knowing:

- Milestones are not copied when a project is duplicated, a repeating task's next occurrence gets none, they do not
  update live, and they cannot yet be set from the new-task box, table columns, bulk actions or CSV import.
- The overview has no calculated health score, does not show status on the project list, and its tracked hours exclude
  running timers. It shows no approvals because approvals do not exist.
- Workload splits shared tasks equally, does not update live, and counts only projects the reader can see. Setting
  workspace and personal hours through the interface is covered by database tests, not a browser test.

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
tasks and dependencies whose dates clash, lists tasks without dates separately, and is read-only for viewers. It was verified against the stand-in
backend, not real Supabase, and its speed on very large projects was not measured.

## Deferred, and why

One round cannot finish and test the whole brief. Order and open decisions are in the
[roadmap](<knowledge-base/Roadmap/Improvement Roadmap.md>).

| Item                                                  | Where it stands                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Custom fields, task types, defaults in templates      | Not started (Milestone B); the largest remaining data change                                     |
| Moving a task to another project                      | Not started (B); milestone mapping is decided then                                               |
| More bulk actions, reminders, approvals               | Not started (B). The table already changes status, priority, assignee, sprint, milestone         |
| Relationships, description history                    | Not started (B)                                                                                  |
| Recently viewed, dashboard, timeline, summary, export | Not started (C). Recent projects already exist                                                   |
| Saving a project as a template                        | Not started (C). Built-in templates and duplication exist                                        |
| Swimlanes, automation, installable app, Khmer         | Not started (D)                                                                                  |
| Time tracking refinements, generated types, pnpm      | Not started (E). Long lists are cut without saying so; totals include everything                 |
| Polish, mobile, accessibility, real Supabase tests    | Only partly: new screens use labelled controls and fold on phones; none was checked in a browser |
| GitHub status sync, webhooks, automatic linking       | Evaluated: optional, and needs a GitHub App only you can create                                  |

## Evaluated only

| Idea                | View                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------ |
| Automation rules    | Useful later; start with "when moved to X, do Y" as database triggers. High testing cost   |
| Installable web app | Cheap to add a manifest and icons; low risk                                                |
| Offline editing     | Expensive: needs conflict handling. Not recommended                                        |
| English and Khmer   | Worth doing for a portfolio from Cambodia; requires moving all text into translation files |
| Integrations        | Add one at a time, with GitHub first                                                       |
| Advanced reporting  | Wait for real usage data                                                                   |
