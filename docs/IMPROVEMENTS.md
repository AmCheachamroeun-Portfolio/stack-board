# Improvement summary

December 2026. Status words used below:

- **Verified** — implemented and exercised by an automated test or a measurement, locally.
- **Needs manual testing** — implemented, but depends on something that was not available (real Supabase, providers).
- **Deferred** / **Future** — not built.

Nothing here is live until the migrations are applied and the code is deployed.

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
analytics, and archive with undo.

The timeline shows the tasks matching the current filters, grouped and sorted like the list. It marks today, overdue
tasks and dependencies whose dates clash, lists tasks without dates separately, and is read-only for viewers. It needs
no database change. Milestones are not part of it: they need a new column. It was verified against the stand-in
backend, not real Supabase, and its speed on very large projects was not measured.

## Deferred, and why

| Item                                              | Reason                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Task templates                                    | Project templates and "duplicate task" cover the common case for now                                         |
| GitHub repository, pull request, commit links     | Pasted links come next and need a new table; reading status from GitHub needs a GitHub App only you can make |
| Time tracking                                     | Needs new tables and policies; apply and verify the four waiting migrations first                            |
| Workload view                                     | Analytics already counts open work per person; planning by date and estimate is a separate view              |
| Custom fields                                     | Needs new tables, policies and changes to filters, table, CSV and templates                                  |
| More bulk actions (labels, dates), on other views | The table already changes status, priority, assignee and sprint in bulk, and archives                        |
| Timeline milestones and touch dragging            | Milestones need a column; touch dragging would compete with scrolling                                        |

## Evaluated only

| Idea                | View                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------ |
| Automation rules    | Useful later; start with "when moved to X, do Y" as database triggers. High testing cost   |
| Installable web app | Cheap to add a manifest and icons; low risk                                                |
| Offline editing     | Expensive: needs conflict handling. Not recommended                                        |
| English and Khmer   | Worth doing for a portfolio from Cambodia; requires moving all text into translation files |
| Integrations        | Add one at a time, with GitHub first                                                       |
| Advanced reporting  | Wait for real usage data                                                                   |
