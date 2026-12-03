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
```

Also: `project_favorites`, `project_visits` and `saved_views` (per person), `task_recurrences` (one repeat rule on the
open occurrence of a task), and `storage_deletion_queue` (files waiting to be removed).

## Integrity rules enforced by the database

| Rule                                                                  | How                                               |
| --------------------------------------------------------------------- | ------------------------------------------------- |
| A workspace always has exactly one owner                              | Unique partial index and a deferred trigger       |
| A task's column, sprint, parent and labels belong to the same project | Composite foreign keys                            |
| One active sprint per project                                         | Unique partial index                              |
| No dependency or subtask cycles                                       | Triggers, serialised with advisory locks          |
| Task numbers are unique and sequential                                | Counter updated under a row lock in `create_task` |
| One pending invitation per address per workspace                      | Unique partial index                              |
| Only safe link protocols in rich text, size capped                    | Check constraint on the stored editor JSON        |
| Due dates are not before start dates                                  | Check constraints                                 |
| Removed members lose their task assignments                           | Triggers                                          |
| Completing a repeating task creates the next occurrence only once     | Trigger with a row lock                           |
| Avatar and logo paths stay inside the owner's own folder              | Check constraints (for new writes)                |

Rich text is stored as editor JSON, never as HTML.

## Functions

**Reading** (run with the caller's permissions): `get_context`, `get_members`, `list_projects`, `get_board`,
`get_task`, `get_task_cards`, `get_my_tasks`, `get_home`, `get_analytics`, `get_burndown`, `search_workspace`.

**Writing** (run with elevated rights, and check the caller first):

| Area        | Functions                                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Workspaces  | `create_workspace`, `set_workspace_archived`, `delete_workspace`, `change_member_role`, `remove_member`, `transfer_ownership` |
| Invitations | `create_invitation`, `revoke_invitation`, `get_invitation`, `my_invitations`, `respond_to_invitation`                         |
| Projects    | `create_project`, `duplicate_project`, `move_column`, `delete_column`                                                         |
| Tasks       | `create_task`, `move_task`, `duplicate_task`, `bulk_update_tasks`                                                             |
| Sprints     | `start_sprint`, `complete_sprint`                                                                                             |
| Added       | `ensure_account` (repairs only the caller), `create_project_from_template`, `import_tasks` (1–200 rows, all or none)          |
| System      | `prepare_account_deletion`, `run_deadline_notifications` (not callable by signed-in users)                                    |

Internal helpers live in a `private` schema that the Data API does not expose.

## Sprint history

`sprint_events` records each change in sprint scope and completion as it happens. The burndown chart reads only this
history, so it shows what actually occurred.

## Search and performance

- Read policies test membership against a set built once per statement (`private.viewable_project_ids()` and similar),
  not by calling a function for each row. See [PERFORMANCE.md](PERFORMANCE.md).
- Full-text index on title and description, trigram index on titles.
- Partial indexes for board order, due dates, sprints and unread notifications.
- Inbox pages through notifications 30 at a time.
- A daily job creates deadline notifications (`pg_cron` on Supabase, also run by the maintenance route; duplicates are
  ignored).

## Migrations

Files in `supabase/migrations`, applied in order:

| File                         | Contents                                    |
| ---------------------------- | ------------------------------------------- |
| `…100_schema`                | Types, tables, constraints, indexes         |
| `…200_authorization`         | Grants and row level security policies      |
| `…300_triggers`              | Integrity, history, activity, notifications |
| `…400_rpc`                   | Transactional write functions               |
| `…500_queries`               | Read functions                              |
| `…600_storage_realtime`      | Buckets, file policies, realtime            |
| `…700_schedule`              | Daily job and function privileges           |
| `…120000_read_performance`   | Faster reads, card refresh                  |
| `…120100_account_recovery`   | Repair incomplete accounts                  |
| `…120200_security_hardening` | Picture path rules                          |
| `…120300_features`           | Saved views, repeats, templates, import     |

The first seven are applied to the hosted project. Rollback scripts for the last four are in `supabase/rollback/`;
see [DEPLOYMENT.md](DEPLOYMENT.md#updating-the-hosted-database).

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
