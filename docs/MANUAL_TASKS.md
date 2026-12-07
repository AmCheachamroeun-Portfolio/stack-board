# Manual tasks

Hosted and release checks that need your accounts or a decision. The [verification report](../projects/stack-board/VERIFICATION_REPORT.md) records the completed local checks. The portfolio transfer and Cloudinary setup are recorded in the [portfolio handover](../projects/stack-board/PORTFOLIO_HANDOVER.md).

## 1. Prepare a staging target

- [ ] Review the working-tree diff and confirm the selected staging environment before changing data.
- [ ] After applying migrations in staging, regenerate and compare database types.

## 2. Review the hosted migration ledger

- [ ] Compare the deployed migration versions with the [migration ledger](DEPLOYMENT.md#updating-the-hosted-database). Back up the target and preview any pending migrations before applying them.
- [ ] Confirm the notification enum migration precedes dependent files, attachment storage is private, and the reminder and automation jobs run at their expected intervals.
- [ ] Exercise rollback and reapply in staging before promoting changes to the live project.

## 3. Review CI templates and release checks

The [CI workflow](examples/github/ci.yml) and [Dependabot configuration](examples/github/dependabot.yml) are inactive drafts. Review them before placing the workflow in `.github/workflows/` and Dependabot configuration in `.github/`. Confirm the quality, database, and browser jobs succeed, then configure branch protections, Dependabot alerts, and secret scanning as appropriate.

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
      their intended audiences. Check invitation, email confirmation, password reset, session expiry, and configured Google OAuth.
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
      focus, touch scrolling, drag cancellation and screen-reader labels in Safari, Firefox and Chromium. Check hosted screens at desktop and phone widths, including dark mode and Khmer fonts.

## 6. Optional

- [ ] **Email:** verify a sending domain in Resend, set `NUXT_RESEND_API_KEY` and `NUXT_EMAIL_FROM` in Vercel, invite an
      address that is not yours and confirm it arrives. Until then, copy invitation links by hand
- [ ] **GitHub sign-in:** OAuth app with callback `https://<ref>.supabase.co/auth/v1/callback`, enabled in Supabase
- [ ] **Docker:** `pnpm db:start`, `pnpm test:db`, `pnpm test:e2e` (local settings only, see step 1), `pnpm db:types`
- [ ] **Backups:** confirm backup and restore coverage for the hosted database
- [ ] Open `docs/` as an Obsidian vault and start at `knowledge-base/StackBoard`
- [ ] Choose a license for public reuse.
