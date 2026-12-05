# Database

PostgreSQL on Supabase. Think of it as a set of linked spreadsheets that refuse to let you read or edit rows you are
not entitled to.

## Relationships

```mermaid
erDiagram
  profiles ||--o{ workspace_members : joins
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ workspace_invitations : sends
  workspaces ||--o{ projects : contains
  projects ||--o{ project_members : "restricted access"
  projects ||--o{ board_columns : has
  projects ||--o{ sprints : plans
  projects ||--o{ tasks : contains
  projects ||--o{ labels : defines
  board_columns ||--o{ tasks : holds
  sprints |o--o{ tasks : includes
  sprints ||--o{ sprint_events : records
  tasks |o--o{ tasks : subtask
  tasks ||--o{ task_assignees : assigned
  tasks ||--o{ task_labels : tagged
  labels ||--o{ task_labels : used
  tasks ||--o{ checklist_items : has
  tasks ||--o{ task_dependencies : blocks
  tasks ||--o{ comments : discussed
  tasks ||--o{ attachments : has
  workspaces ||--o{ activity_logs : logs
  profiles ||--o{ notifications : receives
  profiles ||--|| user_preferences : sets
  profiles ||--|| notification_preferences : sets
  tasks ||--o{ development_links : "links to GitHub"
  projects ||--o{ project_repositories : lists
  tasks ||--o{ time_entries : "time on"
  profiles |o--o{ time_entries : logs
  workspaces ||--o{ task_templates : offers
  projects |o--o{ task_templates : "or one project"
  tasks ||--o{ task_watchers : "followed by"
  projects ||--o{ milestones : "aims for"
  milestones |o--o{ tasks : gathers
  workspaces ||--o| workspace_capacity : "default hours"
  workspace_members ||--o| member_capacity : adjusts
  projects ||--o{ project_allocations : "shares of time"
  workspace_members ||--o{ availability_exceptions : "different hours"
```

Also: `project_favorites`, `project_visits` and `saved_views` (per person), `task_recurrences` (one repeat rule on the
open occurrence of a task), and `storage_deletion_queue` (files waiting to be removed).

## Integrity rules enforced by the database

| Rule                                                                                  | How                                                   |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A workspace always has exactly one owner                                              | Unique partial index and a deferred trigger           |
| A task's column, sprint, milestone, parent and labels belong to the same project      | Composite foreign keys                                |
| One active sprint per project                                                         | Unique partial index                                  |
| No dependency or subtask cycles                                                       | Triggers, serialised with advisory locks              |
| Task numbers are unique and sequential                                                | Counter updated under a row lock in `create_task`     |
| One pending invitation per address per workspace                                      | Unique partial index                                  |
| Only safe link protocols in rich text, size capped                                    | Check constraint on the stored editor JSON            |
| Due dates are not before start dates                                                  | Check constraints                                     |
| Removed members lose their task assignments                                           | Triggers                                              |
| Completing a repeating task creates the next occurrence only once                     | Trigger with a row lock                               |
| Avatar and logo paths stay inside the owner's own folder                              | Check constraints (for new writes)                    |
| A person has at most one running timer, and the server sets its start and stop        | Unique partial index; times are not client columns    |
| A development link is a real GitHub address; its kind and repository are read from it | Trigger; those columns are not writable               |
| A stored task template can always be used                                             | Typed list columns with the same limits as real tasks |
| You can only follow a task as yourself, and leaving a workspace ends your follows     | Column grants, policy and a trigger                   |
| An archived milestone keeps its tasks but takes no new ones                           | Trigger                                               |
| The database records when a milestone was completed or archived                       | Trigger; the time sent by a client is ignored         |

Rich text is stored as editor JSON, never as HTML.

## Functions

**Reading** (run with the caller's permissions): `get_context`, `get_members`, `list_projects`, `get_board`,
`get_task`, `get_task_cards`, `get_my_tasks`, `get_home`, `get_analytics`, `get_burndown`, `search_workspace`,
`get_task_time`, `get_my_time`, `get_project_time`, `get_workload`.

One read is different: `get_active_timer` runs with elevated rights, so a person can still see and stop their own timer
after losing access to its project. It returns only their own timer, and hides the task's name if they may no longer
read it.

**Writing** (run with elevated rights, and check the caller first):

| Area           | Functions                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Workspaces     | `create_workspace`, `set_workspace_archived`, `delete_workspace`, `change_member_role`, `remove_member`, `transfer_ownership` |
| Invitations    | `create_invitation`, `revoke_invitation`, `get_invitation`, `my_invitations`, `respond_to_invitation`                         |
| Projects       | `create_project`, `duplicate_project`, `move_column`, `delete_column`                                                         |
| Tasks          | `create_task`, `move_task`, `duplicate_task`, `bulk_update_tasks`                                                             |
| Sprints        | `start_sprint`, `complete_sprint`                                                                                             |
| Added          | `ensure_account` (repairs only the caller), `create_project_from_template`, `import_tasks` (1–200 rows, all or none)          |
| Time           | `start_timer`, `stop_timer`                                                                                                   |
| Capacity       | `set_workspace_capacity`, `set_member_capacity`, `set_project_allocation`                                                     |
| Task templates | `create_task_from_template`, `save_task_as_template`                                                                          |
| System         | `prepare_account_deletion`, `run_deadline_notifications` (not callable by signed-in users)                                    |

Internal helpers live in a `private` schema that the Data API does not expose.

## Sprint history

`sprint_events` records each change in sprint scope and completion as it happens. The burndown chart reads only this
history, so it shows what actually occurred.

## Search and performance

- Read policies test membership against a set built once per statement (`private.viewable_project_ids()` and similar),
  not by calling a function for each row. See [PERFORMANCE.md](PERFORMANCE.md).
- Full-text index on title and description, trigram index on titles.
- A running timer is one row with a start time. The clock ticks in the browser; nothing is written while it runs.
- Partial indexes for board order, due dates, sprints and unread notifications.
- Inbox pages through notifications 30 at a time.
- A daily job creates deadline notifications (`pg_cron` on Supabase, also run by the maintenance route; duplicates are
  ignored).

## Migrations

Files in `supabase/migrations`, applied in order:

| File                                  | Contents                                                       |
| ------------------------------------- | -------------------------------------------------------------- |
| `…100_schema`                         | Types, tables, constraints, indexes                            |
| `…200_authorization`                  | Grants and row level security policies                         |
| `…300_triggers`                       | Integrity, history, activity, notifications                    |
| `…400_rpc`                            | Transactional write functions                                  |
| `…500_queries`                        | Read functions                                                 |
| `…600_storage_realtime`               | Buckets, file policies, realtime                               |
| `…700_schedule`                       | Daily job and function privileges                              |
| `…120000_read_performance`            | Faster reads, card refresh                                     |
| `…120100_account_recovery`            | Repair incomplete accounts                                     |
| `…120200_security_hardening`          | Picture path rules                                             |
| `…120300_features`                    | Saved views, repeats, templates, import                        |
| `…04090000_development_links`         | GitHub links on tasks, project repositories                    |
| `…04100000_time_tracking`             | Time entries, timers, time reports                             |
| `…04110000_task_templates`            | Task templates                                                 |
| `…04120000_watcher_notification_type` | One new notification kind (its own file: Postgres requires it) |
| `…04121000_task_watchers`             | Following tasks, two notification settings, wider notices      |
| `…04130000_milestones`                | Milestones, a milestone on each task, board and card reads     |
| `…04131000_project_health`            | Manually set project status, explanation, who and when         |
| `…04132000_capacity`                  | Capacity settings, project shares, availability, workload read |
| `…04140000_milestone_integration`     | Milestones in task creation, bulk, import, copies, templates   |
| `…04141000_team_availability`         | Holidays, leave kinds, own entries, workload read, live topic  |
| `…04142000_project_list_health`       | Project status in the project list                             |
| `…04143000_attachment_verification`   | Check status for files, stricter storage rules, orphan list    |

See the [deployment migration ledger](DEPLOYMENT.md#updating-the-hosted-database) for the pending productivity
files, hosted-state assumptions and rollback effects. The enum additions have their own migration because later
files use the new values. Rollbacks for the pending changes live in `supabase/rollback/`.

Custom fields and values are project-scoped. Reminders are visible only to their owner. Approval decisions and
moves take task locks before changing approval records. Bulk edits lock and recheck the selected tasks before
writing. Workspace Roadmap and weekly summary reads rely on row level security.

The current feature-expansion migrations are listed in order in the
[deployment ledger](DEPLOYMENT.md#updating-the-hosted-database). Description changes create history in the same
transaction, with a maximum of 100 snapshots per task. Readers must be able to open the task in the same project
where its description version was recorded. A baseline snapshot records when history began; its original author is
unknown. Project notes use a revision check to avoid replacing a newer edit.

CSV headers named `Field: <name>` match existing fields in the destination project. Select values use option names
and multi-select values use JSON arrays of names. Checkboxes use `true` or `false`, dates use ISO dates. The import
writes task data and field values atomically. A project manager can configure an internal request form. Project
editors can submit it, and the task and custom values commit together. A private receipt ties each submission
ID to its resulting task, scoped to the submitting user and project. Workspace JSON exports use `format_version: 1` and identify the
dataset, workspace, and rows. CSV uses the same stable names and serializes nested values as JSON. Workspace
exports use 100-row pages, with a 5,000-row and approximately 8 MiB client limit. Each page checks the current
workspace role and project RLS. A multi-page export reads current data at each page.

To change the schema:

```bash
pnpm exec supabase migration new short_description
# edit the new file
pnpm db:reset      # local only: rebuilds the database and reloads sample data
pnpm db:types      # refresh shared/types/database.types.ts (needs Docker)
pnpm test:db
```

Every new table needs RLS enabled, explicit grants and policies, and a test. Never edit a migration that has already
been applied to a hosted database; add a new one.

`supabase/seed.sql` creates accounts with a published password. It is for local development only.

### Expansion from 5dea0ec

- Relationship endpoints are task UUIDs. Same-workspace related and duplicate links are readable only when both
  current projects are accessible, and writes require edit access to both. Relates-to is symmetric. Duplicates is
  directed and the opposite direction is rejected for the same pair. Existing blocking links use the original
  project-local dependency model and its cycle guard.
- Checklist copy appends unchecked items in their original order. Checklist templates belong to a project.
  Conversion creates a child task and removes the item in one transaction. Longer item text is kept in the new
  subtask's description.
- Recurring generation takes the source task's local due date or today's date in the saved time zone, whichever
  is later. Future dates use the fixed anchor and the stored interval. Monthly and yearly rules clamp to the last
  day of shorter months and recover their anchor day on later dates. A weekly rule without selected days uses the
  anchor weekday. Skipping consumes the next scheduled date and does not increment the count of created tasks.
  Upgraded series count from the current occurrence. The preview reads the saved rule.
- Sprint burnup shows recorded scope and completed work for each date. A sprint with no event history has no
  series. Story points are used when the history contains point estimates. Retrospective edits use version-based
  concurrency protection and follow-up task requests use a client-generated ID for retry deduplication.
- Personal task collections join to current task and project access. Section counts cover all matches. Page
  contents use stable ordering and calendar-date filters for due dates. The page supplies the local date for due
  buckets. The existing recent-task history retains the latest 30 visits per account.
- Project Files lists only `passed` attachments on unarchived tasks. It uses the existing bucket and signs each
  view/download at the time of use. Existing legacy attachments keep their previous task-panel behavior.
- Goal progress uses completed divided by eligible linked tasks. Archived tasks and tasks in other projects are
  excluded from the calculation. A goal with no eligible linked tasks has unavailable automatic progress.
- Project mutes suppress new ordinary project notifications at insert time. Existing inbox records and invitations
  remain visible. An intentionally muted personal reminder is consumed when due.
- Note history records the previous content when a title, category or body changes. Restoring a prior version
  preserves the current version in the history. Pre-expansion historical edits cannot be reconstructed. Audit
  records begin at installation and retain identifiers, timestamps and limited administrative context. No tokens,
  invitation addresses, credentials, attachment URLs, task descriptions, or note bodies enter the audit log.
- Workspace export JSON format version 2 contains dataset, workspace/project UUIDs, export timestamp, row count,
  optional date bounds and rows. CSV uses deterministic columns with JSON encoded for nested values. Note bounds
  use the most recent edit in UTC and time entry bounds use the recorded work date. Pages are checked against
  current permissions and ordered by stable identifiers. A concurrent edit can change data between pages.
  Exports stop with an error before downloading if they exceed 5,000 rows or the approximately 8 MiB data limit.
- Search history is scoped to the signed-in account and workspace. A search is saved when a result is chosen.
  The latest five distinct terms persist across sessions and can be cleared from the command palette. Goal search
  uses active, authorized goal records.
