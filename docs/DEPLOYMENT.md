# Deployment

Supabase holds the data; Vercel serves the app. The account-level steps are collected as a checklist in
[MANUAL_TASKS.md](MANUAL_TASKS.md). Your project already exists, so for this update start at
[Updating the hosted database](#updating-the-hosted-database). Sections 1 and 2 describe a fresh setup.

The installed Supabase CLI (3.5.0) targets your **local** database unless you add `--remote`.

## 1. Supabase

1. Create a **new** project. Choose a region near your users (Singapore is closest to Cambodia).
2. Apply the schema:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <your-ref>
   pnpm exec supabase db push --remote --dry-run   # read what will change
   pnpm exec supabase db push --remote
   ```

   Never run `supabase db reset --remote`: it erases the hosted database. Do not pass `--include-seed`.

3. This creates the tables, policies, functions, both storage buckets, the realtime publication and the daily job.
4. **Authentication → Providers → Email:** keep "Confirm email" on. Set a minimum password length of 10 requiring
   letters and digits.
5. **Authentication → URL configuration:** set the Site URL to your production address and allow
   `https://your-domain/**` as a redirect URL.
6. **Authentication → SMTP:** add your own SMTP provider. Supabase's built-in sender is for testing and very limited.
7. **Realtime settings:** turn off public channel access, so only authorised private channels are used.
8. **OAuth (optional):** in Google or GitHub, set the callback to
   `https://<your-ref>.supabase.co/auth/v1/callback`, then paste the ID and secret into the provider in Supabase.

## 2. Vercel

1. Import the repository. The Nuxt preset and pnpm are detected automatically. Use Node.js 22.
2. Add environment variables:

   | Name                       | Value                                    |
   | -------------------------- | ---------------------------------------- |
   | `NUXT_PUBLIC_SUPABASE_URL` | Project URL                              |
   | `NUXT_PUBLIC_SUPABASE_KEY` | Publishable (anon) key                   |
   | `NUXT_PUBLIC_APP_URL`      | `https://your-domain`                    |
   | `NUXT_SUPABASE_SECRET_KEY` | Secret (service_role) key                |
   | `NUXT_CRON_SECRET`         | Long random string                       |
   | `CRON_SECRET`              | The same string                          |
   | `NUXT_RESEND_API_KEY`      | Optional                                 |
   | `NUXT_EMAIL_FROM`          | Optional, on a domain verified in Resend |

3. Deploy. `vercel.json` schedules `/api/cron/maintenance` once a day; Vercel sends `CRON_SECRET` with it.

Preview deployments should use a separate Supabase project, not production.

## 3. Check the deployment

- [ ] Register, confirm the email, sign in, sign out, reset the password
- [ ] Invite a second account; the link works once
- [ ] A Viewer cannot edit; a restricted project is hidden from a Member who was not added
- [ ] Two browsers on one board see each other's changes and presence
- [ ] Upload, download and delete an attachment
- [ ] Call the maintenance route without the secret and get `401`

## Updating the hosted database

The last recorded hosted state includes the migrations through `20261204132000`. Confirm the hosted history for the
four files beginning at `20261204140000`. The ten productivity migrations beginning at `20261204150000` are pending.
Apply pending files in version order. The notification-enum file must commit before any later file uses its values.

| File                                             | What it does                                                                                                                           | If something is wrong                                                                            |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `20261203120000_read_performance`                | Faster read policies and functions, three indexes, `get_task_cards`                                                                    | Rollback restores the originals                                                                  |
| `20261203120100_account_recovery`                | Repair function; fills in missing profiles, preferences, workspaces                                                                    | Rollback removes functions, keeps rows                                                           |
| `20261203120200_security_hardening`              | Limits picture paths to the owner's folder                                                                                             | Rollback restores the original                                                                   |
| `20261203120300_features`                        | Saved views, repeating tasks, templates, CSV import                                                                                    | Rollback deletes saved views and rules                                                           |
| `20261204090000_development_links`               | Two tables for GitHub links; board and task reads include them                                                                         | Rollback deletes the links                                                                       |
| `20261204100000_time_tracking`                   | Time entries and timer functions                                                                                                       | Rollback deletes all tracked time                                                                |
| `20261204110000_task_templates`                  | Task template table and two functions                                                                                                  | Rollback deletes templates, not tasks                                                            |
| `20261204120000_watcher_notification_type`       | Adds the `task_updated` notification kind                                                                                              | No rollback; an unused value is harmless                                                         |
| `20261204121000_task_watchers`                   | Follower table; two settings columns; who gets notified                                                                                | Rollback deletes follows and those notices                                                       |
| `20261204130000_milestones`                      | Milestone table; a `milestone_id` column on tasks; wider reads                                                                         | Rollback deletes milestones, not tasks                                                           |
| `20261204131000_project_health`                  | Four status columns on projects, a trigger and one grant                                                                               | Rollback deletes the statuses                                                                    |
| `20261204132000_capacity`                        | Four capacity tables and four functions; existing tables unchanged                                                                     | Rollback deletes capacity settings                                                               |
| `20261204140000_milestone_integration`           | One template column; wider task functions                                                                                              | Rollback forgets template milestone names                                                        |
| `20261204141000_team_availability`               | Holiday table, a kind on availability, live topic, workload read                                                                       | Rollback deletes holidays and the kinds                                                          |
| `20261204142000_project_list_health`             | The project list also returns status                                                                                                   | Rollback restores the original                                                                   |
| `20261204143000_attachment_verification`         | Two attachment columns (existing files: `legacy`), stricter rules                                                                      | Rollback removes the check state                                                                 |
| `20261204150000_productivity_notification_types` | Adds reminder, approval and automation notification kinds                                                                              | Rollback deletes their notices and keeps the enum values                                         |
| `20261204151000_language_and_dashboard`          | Adds locale and dashboard preferences                                                                                                  | Rollback removes saved preferences                                                               |
| `20261204152000_custom_fields`                   | Field definitions, values, validation and copy integration                                                                             | Rollback deletes field definitions and values                                                    |
| `20261204153000_task_reminders`                  | Private reminders, delivery and preference defaults                                                                                    | Rollback removes reminders, settings and schedule                                                |
| `20261204154000_task_approvals`                  | Approval requests, decisions and membership cleanup                                                                                    | Rollback removes approval history                                                                |
| `20261204155000_productivity_reads`              | Recent views, workspace Roadmap, weekly summary and digest authorization                                                               | Rollback removes recent view history and reads                                                   |
| `20261204156000_automation`                      | Project rules, run history and due-date processing                                                                                     | Rollback removes rules, history and schedule                                                     |
| `20261204157000_task_move_and_bulk_edit`         | Task moves, previews, advanced bulk edits and cascading project keys                                                                   | Rollback restores foreign keys. Previously moved tasks stay in their destination                 |
| `20261204158000_project_templates`               | Workspace template snapshots and project creation from a snapshot                                                                      | Rollback removes snapshots. Projects created from them stay                                      |
| `20261204159000_time_totals`                     | Adds full weekly time totals and counts for capped reports                                                                             | Rollback restores the older report shape                                                         |
| `20261204160000_task_description_history.sql`    | Project-scoped history, 100 snapshots per task, recorded by the task write                                                             | Dropping the table removes all recorded history                                                  |
| `20261204161000_project_notes.sql`               | Project notes, search index, RLS and revision checks                                                                                   | Dropping the table removes all created notes                                                     |
| `20261204162000_checklist_order.sql`             | Transactional checklist reordering                                                                                                     | Removing the function keeps the last saved order                                                 |
| `20261204163000_task_csv_fields.sql`             | Validated custom-field CSV import in the task creation transaction                                                                     | Restore the previous three-argument function before removing the overload. Imported data remains |
| `20261204164000_personal_time_pages.sql`         | Keyset pagination and project-filtered totals on personal time                                                                         | Removing the function keeps time entries                                                         |
| `20261204165000_workspace_search_items.sql`      | Search notes, milestones and sprints under existing RLS. Depends on project notes and milestones                                       | Removing the function keeps source data                                                          |
| `20261204166000_workspace_export.sql`            | Admin and owner exports scoped by project RLS. Depends on fields, milestones and time tracking                                         | Removing the function keeps source data                                                          |
| `20261204167000_bulk_task_type.sql`              | Adds type to the existing atomic bulk edit. Depends on the advanced bulk edit migration                                                | Restore the previous function definition. Saved types remain                                     |
| `20261204168000_internal_task_forms.sql`         | One editable internal form per project, atomic submission RPC, and retry receipts. Depends on custom fields and existing task creation | Dropping the form and receipts removes form settings and retry history. Created tasks remain     |

The nine feature-expansion migrations above were reviewed as source and have not been applied. They require the
existing Supabase project setup and the earlier migrations in the ledger. They add no environment variables,
schedules, storage buckets, Realtime publications, or provider configuration. Prefer a forward correction once notes
or description snapshots exist. Preserve those rows before reversing either table migration.

The four milestone, availability, project list and attachment files had earlier PostgreSQL 16 checks with a
Supabase shim. The ten productivity migration and rollback files received static review only.

**Compatibility and scheduling.**

- _New app, old database:_ the app runs; holidays, leave kinds, list status and file checks are simply absent.
- _Old app, new database:_ works, except that new uploads stay readable only by their uploader until the new code is
  deployed and checks them, and a deleted file is removed by the daily job instead of at once. **Deploy right after
  applying.**
- File checks use the existing `NUXT_SUPABASE_SECRET_KEY`. The server maintenance fallback also uses the existing cron
  secret. Optional email digests resume once `20261204155000_productivity_reads` is applied, with current recipient
  authorization and the account's saved language.
- Verify `stackboard-reminders` (every five minutes) and `stackboard-due-automations` (every fifteen minutes) in
  Supabase Cron. Without `pg_cron`, the maintenance route runs both on the host’s schedule. Reminders also check once
  a minute while the signed-in app is open and visible.
- After applying, open Workload and a project board in two windows to check that the private channels refresh.

**One change in behaviour** once `20261204121000` is applied: assignees, the reporter and followers get a notice when a
task's due date or priority changes, or it is archived or restored. New tasks are followed by whoever creates them.
Each person can switch both off under **Settings → Account**. Existing tasks gain no followers.

### 1. Back up

```bash
pnpm exec supabase db dump --remote -f ../stackboard-schema.sql
pnpm exec supabase db dump --remote --data-only -f ../stackboard-data.sql
```

These commands need Docker; without it, use `pg_dump` with the connection string from the dashboard. Keep the files
**outside** the project folder: they contain personal data.

### 2. Preview (read-only, in the Supabase SQL editor)

These are for the 3 December files; skip them if those are already applied. The 4 December files only add things.

```sql
-- Accounts the recovery migration will complete.
select count(*) from auth.users u where u.deleted_at is null and (
  not exists (select 1 from public.profiles p where p.id = u.id)
  or not exists (select 1 from public.user_preferences p where p.user_id = u.id)
  or not exists (select 1 from public.notification_preferences p where p.user_id = u.id)
  or not exists (select 1 from public.workspace_members m where m.user_id = u.id));

-- Both should be 0. A row counted here could not be edited after the hardening migration until its picture is cleared.
select count(*) from public.profiles
  where avatar_path is not null and not starts_with(avatar_path, 'users/' || id || '/');
select count(*) from public.workspaces
  where logo_path is not null and not starts_with(logo_path, 'workspaces/' || id || '/');
```

### 3. Apply

```bash
pnpm exec supabase migration list --remote        # see which files are pending
pnpm exec supabase db push --remote --dry-run     # must list exactly those pending files
pnpm exec supabase db push --remote
pnpm exec supabase migration list --remote        # nothing left pending
```

### 4. Check

- The first preview query returns `0`.
- Sign in; open Home and a board; create and move a task.
- Project actions offers import and export; the toolbar offers saved views; a task shows **Repeats**.
- A task shows **Development**, **Time** and **Followers**; project settings shows **Task templates**.
- A project shows **Milestones**; **Overview** offers **Set status** to a project manager.
- **Workload** in the sidebar lists people and their hours; an owner or admin sees **Capacity settings**.

### 5. Deploy the code

Apply the migrations first, then deploy. The new code also copes with the old database: it reloads whole boards, and
sections that need a missing table stay hidden or say a database update is needed. One exception: the task menu still
offers **Save as template…**, which would show an error until the templates migration is applied. The old code works
with the new database, except that the new kind of notice has an empty headline until you deploy.

### Rolling back

Scripts are in `supabase/rollback/`. They are **not** migrations and nothing runs them automatically. Prefer fixing
forward with a new migration. If you must: back up, run the script in the SQL editor, newest migration first, then
record it with `pnpm exec supabase migration repair --status reverted <version> --remote`.

On a local copy, running the four 3 December scripts returned the schema to that of the original seven migrations, the
original 51 permission tests passed, and the migrations applied again. Running the four 4 December scripts returned the
schema to that of the eleven earlier migrations, apart from the added notification kind; the tests for those eleven
passed, the migrations applied again and all 240 tests passed. The rollbacks for `20261204130000` and
`20261204131000` and `20261204132000` were each run straight after their migration: the schema and the realtime publication came back
identical, and the migration applied again.

The four earlier milestone, availability, project list and attachment rollbacks ran newest first on a local copy.
Database test files 001 to 012 then passed and the migrations applied again. The productivity rollback scripts
still need staging verification. Export records you need before rollback and reverse dependent migrations first.

## Releasing later changes

Add a new migration, test it locally, preview with `db push --remote --dry-run`, apply, then deploy the code that needs
it. Keep migrations compatible with the previous version of the app.

## Sign-in addresses

| Where                    | Value                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------- |
| Google / GitHub callback | `https://<ref>.supabase.co/auth/v1/callback`                                            |
| Supabase Site URL        | `https://stack-board.vercel.app`                                                        |
| Supabase redirect URLs   | `https://stack-board.vercel.app/**` and `http://localhost:3000/**`                      |
| App return path          | `/confirm?next=…` (OAuth and email confirmation); password reset adds `/reset-password` |

Keep the localhost entry so sign-in keeps working on your machine.

## Free-tier limits

Checked against provider pages in December 2026. Plans change, so confirm before relying on them.

| Service       | Limit that matters                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase Free | 500 MB database, 1 GB files, 5 GB egress, 50,000 monthly active users, 200 concurrent realtime connections, 2 million realtime messages a month |
| Supabase Free | Projects pause after a week without activity; 2 active projects; no automatic backups                                                           |
| Supabase mail | The built-in sender allows only a few messages an hour; use your own SMTP                                                                       |
| Vercel Hobby  | Non-commercial use only; cron jobs run at most once a day, at some point within the scheduled hour                                              |
| Resend        | Free sending is capped daily and monthly; see their pricing page                                                                                |

Sources: [Supabase pricing](https://supabase.com/pricing),
[Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp),
[Vercel Hobby](https://vercel.com/docs/plans/hobby),
[Vercel cron](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Resend pricing](https://resend.com/pricing).

How StackBoard stays small: cached queries, one request per screen, no polling and no keep-alive tricks, one realtime
channel per open project, and 10 MB per attachment. There is no per-workspace storage quota, so watch the 1 GB.

### Expansion from 5dea0ec

These local migration files follow `20261204168000_internal_task_forms.sql`. Compare the hosted migration ledger
with the complete local history and apply any earlier pending migrations before these files, in filename order.
The new frontend reads these database objects directly and should follow the database update.

| Order | Migration                                          | Purpose                                                                                                                            |
| ----- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `20261204169000_task_relationships.sql`            | Related and duplicate task links. Adds task relationship search and read/write functions.                                          |
| 2     | `20261204169100_checklist_tools.sql`               | Checklist templates and atomic add, copy, apply and conversion functions. Uses the relationship search picker in the frontend.     |
| 3     | `20261204169200_sprint_burnup.sql`                 | Extends the existing sprint history response with recorded task scope for burnup.                                                  |
| 4     | `20261204169300_sprint_retrospectives.sql`         | Retrospective notes and idempotent linked follow-up actions.                                                                       |
| 5     | `20261204169400_task_bookmarks.sql`                | Personal bookmarks and assigned, bookmarked and recently viewed task collection reads. Uses the existing `recent_tasks` migration. |
| 6     | `20261204169500_project_file_library.sql`          | Indexed verified attachment library. Requires attachment verification and existing private Storage policies.                       |
| 7     | `20261204169600_advanced_recurrence.sql`           | Recurrence options, date preview and completion-triggered generation. Depends on existing custom fields and milestones.            |
| 8     | `20261204169700_project_notification_mutes.sql`    | Private project mute settings and delivery guard. Uses the existing notification types and producers.                              |
| 9     | `20261204169800_note_organization_and_history.sql` | Note pinning, categories, archives, history, restore and archived-note search filtering.                                           |
| 10    | `20261204169900_workspace_audit_log.sql`           | Owner/admin audit history and source-table triggers, including checklist templates and note archiving.                             |
| 11    | `20261204170000_project_goals.sql`                 | Project goals, linked work and manual or calculated progress.                                                                      |
| 12    | `20261204170100_workspace_portfolio.sql`           | Portfolio aggregates from existing tasks, time, approvals, sprints, milestones and activity.                                       |
| 13    | `20261204170200_workspace_export_datasets.sql`     | Additional export datasets and date ranges. References the relationship, retrospective, notes and goal migrations.                 |
| 14    | `20261204170300_search_history_and_goals.sql`      | Private, clearable search history and goal results. Requires the goals and notes migrations.                                       |
| 15    | `20261205100000_active_workspace_search.sql`       | Excludes tasks from archived projects in the workspace search RPC.                                                                 |

This expansion adds no environment variables, Storage buckets, scheduled jobs, external services or Realtime
publications. It uses the existing private attachments bucket and project channels. Recurring tasks in this release
are driven by task completion. The existing reminder and automation schedules still apply.

Prefer a forward migration for corrections. A schema reversal that removes the new tables or columns would lose
post-migration links, templates, bookmarks, retrospective notes, mute settings, note versions, audit records or
goals. No lossless reversal is supplied for this expansion.
