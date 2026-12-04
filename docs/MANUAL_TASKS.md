# Manual tasks

Things that need your accounts or your decision, in order of priority. Already done and not repeated here: the cloud
Supabase project, local environment variables, linking the Supabase CLI, the migrations up to `20261204132000`, Google
sign-in, the Vercel deployment, the Resend API key and running the app locally.

Run commands from the project folder.

## 1. Review the working tree

- [ ] Review `git status` and `git diff`, including untracked feature files and migrations.
- [ ] Choose a local or staging Supabase project and verify the app points there before changing data.
- [ ] After migrating the staging schema, regenerate and compare the database types.

## 2. Review and apply pending database migrations

The [migration ledger](DEPLOYMENT.md#updating-the-hosted-database) lists all files in execution order. Confirm
whether the four files from `20261204140000` through `20261204143000` are pending. The ten productivity files are
pending from `20261204150000` through `20261204159000`. The feature-expansion round adds nine incremental
migrations, `20261204160000` through `20261204168000`. Check their presence in order on the chosen database.
No additional environment variables or external integrations are required for the nine new files.

- [ ] Back up the target and preview the migration list before applying it.
- [ ] Confirm the notification enum commits before the reminder, approval and automation files.
- [ ] Confirm the attachment bucket is private and the server has its existing Supabase secret key.
- [ ] Confirm `stackboard-reminders` runs every five minutes and `stackboard-due-automations` every fifteen minutes.
      Check the maintenance fallback and its cron secret if the database does not use `pg_cron`.
- [ ] Apply and exercise the migration and rollback sequence against staging before applying to the live project.

## 3. Turn on GitHub checks, then deploy

GitHub only reads these files from `.github/`. The tool used to edit your project is not allowed to write there, so
the move is yours. `Claude outputs/ci.yml` already contains the latest version (it now includes a non-blocking
dependency audit).

- [ ] Move them:

  ```bash
  mkdir -p .github/workflows
  git mv "Claude outputs/ci.yml" .github/workflows/ci.yml
  git mv "Claude outputs/dependabot.yml" .github/dependabot.yml
  ```

- [ ] Commit on a branch, push, open a pull request
- [ ] Wait for the three CI jobs. This is the first time the database and browser tests run against **real** Supabase,
      so treat failures as findings, not noise
- [ ] Merge, which deploys through Vercel if the repository is connected
- [ ] Protect `main` (Settings → Branches or Rules): require a pull request and the three checks; block force pushes
- [ ] Enable Dependabot alerts and secret scanning with push protection

## 4. Check dashboard settings

I could not see these. Confirm each; change only what is wrong.

**Supabase**

- [ ] Authentication → URL configuration: Site URL `https://stack-board.vercel.app`; redirect URLs include
      `https://stack-board.vercel.app/**` and `http://localhost:3000/**`
- [ ] Authentication → Providers → Email: "Confirm email" on; minimum length 10, letters and digits
- [ ] Authentication → SMTP: your own sender (the built-in one allows very few messages)
- [ ] Realtime settings: public channel access off
- [ ] Storage: the `attachments` bucket is private
- [ ] Integrations → Cron: the `stackboard-deadlines` job exists and succeeds

**Vercel → Environment variables** (Production)

- [ ] `NUXT_PUBLIC_APP_URL` is `https://stack-board.vercel.app`
- [ ] `NUXT_SUPABASE_SECRET_KEY`, `NUXT_CRON_SECRET` and `CRON_SECRET` are set; the last two are identical
- [ ] No secret has a `NUXT_PUBLIC_` name
- [ ] Preview deployments do not use the production database
- [ ] After a day, the cron run in the logs succeeded

## 5. Manual checks by feature

### Access, collaboration and attachments

- [ ] Use a manager, member, viewer and outsider. Confirm restricted projects, approvals, files and templates follow
      their intended audiences. Check sign-in, invitation, account recovery and password reset.
- [ ] With two clients, reconnect after a disconnect and navigate quickly between projects. Check board updates,
      presence, approval status and workload refresh.
- [ ] Upload a valid attachment, a renamed file with mismatched contents and an interrupted upload. Check that a
      second member can open only a released file, and overlap verification with **Check again**.

### Workload, milestones and project overview

- [ ] Compare capacity before and after a holiday, leave, project allocation and a new time entry. Check the
      unestimated list, overload warnings and the second client’s refresh.
- [ ] Create a milestone and use it in quick add, list sorting, CSV import, bulk edits, task templates, duplication and
      recurrence. Check milestone counts, deadlines, health and pending approvals on Overview.

### Fields, moves, templates and bulk actions

- [ ] Create and edit each custom field kind. Remove a selected option, check validation and compare board cards, list
      columns, filters, sorting and a saved view. Duplicate a task and a project and compare field values.
- [ ] Preview a move with subtasks, dependencies, an inaccessible assignee, a running timer and unmatched select
      options. Move it, confirm the data that follows, then query the old and new project from a second client.
- [ ] Try a move across workspaces or into a destination without edit access. Confirm the source stays intact.
      Overlap a move with a bulk edit and confirm the bulk edit cannot apply in the wrong project.
- [ ] Change dates, labels, assignees, milestone, sprint and field values in bulk. Submit one invalid change and
      confirm the full update rolls back. Check archive, restore and delete permissions.
- [ ] Create a task from an old task template, a project from a built-in template and a project from a saved template.
      Verify copied milestones, parents, fields and task templates. Confirm descriptions are opt-in and mention identities are excluded. Review the snapshot as a workspace member.

### Reminders, approvals and automation

- [ ] Set a fixed reminder and a deadline-relative reminder around a local-day boundary. Edit the due date and the
      reminder, open two tabs and confirm one notification. Check archived or completed work and reminder preferences.
- [ ] Have two reviewers approve, then start another request and reject with a comment. Verify cancellation, one open
      request per task, and pending reviewer cleanup after a role or membership change.
- [ ] Trigger each automation type and check history, permission changes, deduplication and rule actions that could
      otherwise trigger another rule. Change the due date while the scheduled job is about to run.

### Dashboard, planning and time

- [ ] Reorder, hide and restore dashboard widgets. Reload and verify preferences on a second device. Compare recent
      tasks, weekly totals and workspace switches for restricted projects.
- [ ] Filter the workspace Roadmap, drag and resize across a month boundary, and verify a rejected stale edit
      restores the task. Check milestones, keyboard date changes and the truncation message in a large workspace.
- [ ] Start and stop a timer across tabs. Edit a manual entry, compare report totals, check cap notices and download
      the weekly CSV. For a week beyond the history cap, compare the full totals to the capped history.

### Installation, Khmer, mobile and accessibility

- [ ] Install on a supported desktop and phone. Open the offline fallback and inspect service-worker storage after
      signing out. Reload when a new version is offered.
- [ ] Switch English and Khmer in auth and account settings. Check persistence, interpolated text, dates, dense
      tables, dialogs and mobile overflow. Have a native speaker review the copy.
- [ ] Drag below **Add task**, across empty columns and around the visible limit in a long column. Check keyboard
      focus, touch scrolling, drag cancellation and screen-reader labels in Safari, Firefox and Chromium.

## 6. Optional

- [ ] **Email:** verify a sending domain in Resend, set `NUXT_RESEND_API_KEY` and `NUXT_EMAIL_FROM` in Vercel, invite an
      address that is not yours and confirm it arrives. Until then, copy invitation links by hand
- [ ] **GitHub sign-in:** OAuth app with callback `https://<ref>.supabase.co/auth/v1/callback`, enabled in Supabase
- [ ] **Docker:** `pnpm db:start`, `pnpm test:db`, `pnpm test:e2e` (local settings only, see step 1), `pnpm db:types`
- [ ] **Backups:** decide how often; the free plan makes none
- [ ] Delete the then empty `Claude outputs` folder
- [ ] Open `docs/` as an Obsidian vault and start at `knowledge-base/StackBoard`
- [ ] Choose a licence; take portfolio screenshots only after step 5 passes
