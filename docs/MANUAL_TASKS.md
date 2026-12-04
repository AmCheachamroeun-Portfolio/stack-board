# Manual tasks

Things that need your accounts or your decision, in order of priority. Already done and not repeated here: the cloud
Supabase project, local environment variables, linking the Supabase CLI, the migrations up to `20261204132000`, Google
sign-in, the Vercel deployment, the Resend API key and running the app locally.

Run commands from the project folder.

## 1. Look over the changes

- [ ] `git status` and `git diff` — nothing has been committed or pushed for you
- [ ] `pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build`
- [ ] With Docker: run the browser tests **against the local database only**, as in
      [TESTING.md](TESTING.md#running-the-browser-tests), then `pnpm test:db` and `pnpm db:types`. If `.env` points at
      your hosted project, running the tests without those local settings would create test accounts there.
      **No browser test has been run for the newest work**
- [ ] `pnpm dev` and click through the app. If `.env` points at your hosted project, what you change there is real data

## 2. Apply the four new database migrations

This changes your hosted database. Follow [DEPLOYMENT.md](DEPLOYMENT.md#updating-the-hosted-database) and deploy the
code right afterwards. Waiting, in this order: `20261204140000_milestone_integration`,
`20261204141000_team_availability`, `20261204142000_project_list_health`, `20261204143000_attachment_verification`.

- [ ] Back up first, and keep the backup outside the project folder
- [ ] `pnpm exec supabase migration list --remote` — exactly those four are pending
- [ ] `pnpm exec supabase db push --remote --dry-run` — it must list exactly those four
- [ ] `pnpm exec supabase db push --remote`
- [ ] Run the checks after applying

Do **not** run `supabase db reset --remote`: it erases the database.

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

## 5. Verify the live site

- [ ] Register with a second email, confirm, sign in, sign out, reset the password
- [ ] Sign in with Google
- [ ] Invite the second account; the link works once
- [ ] A Viewer cannot edit; a restricted project is hidden from a Member who was not added
- [ ] Two browsers on one board see each other's changes and presence
- [ ] Drag one card back and forth between In Review and Done several times: it appears once, and both counts match
      (do this under `pnpm dev` too)
- [ ] Upload, preview, download and delete an attachment; a second member can open it once checked
- [ ] Rename a text file to `.png` and upload it: it is refused
- [ ] Add a holiday and your own leave on **Workload → Availability**; a second window follows without reloading
- [ ] Duplicate a project with milestones; import a CSV with a Milestone column; set a milestone in bulk
- [ ] Create a project from a template, import a CSV, save a view, complete a repeating task
- [ ] Browser console shows no "Content Security Policy" errors on any screen
- [ ] On the Timeline, drag a bar and one of its ends, reload, and check the dates held
- [ ] Paste a GitHub pull request link on a task; add a repository in project settings
- [ ] Start a timer, check it shows in a second tab, stop it, add a manual entry, open **My time** and the project's
      analytics
- [ ] Save a task as a template, then create a task from it
- [ ] Follow a task with the second account, change its due date with the first: one notice arrives
- [ ] In Chrome, open a menu over the board: what is behind it is blurred
- [ ] Create a milestone, add tasks to it and see it on the timeline; set a project status on **Overview**
- [ ] Open **Workload**, change one person's hours, add days off, and check that a Viewer sees no settings button
- [ ] Check on a phone and in Safari
- [ ] Measure speed again ([PERFORMANCE.md](PERFORMANCE.md#cloud-request-times))

## 6. Optional

- [ ] **Email:** verify a sending domain in Resend, set `NUXT_RESEND_API_KEY` and `NUXT_EMAIL_FROM` in Vercel, invite an
      address that is not yours and confirm it arrives. Until then, copy invitation links by hand
- [ ] **GitHub sign-in:** OAuth app with callback `https://<ref>.supabase.co/auth/v1/callback`, enabled in Supabase
- [ ] **Docker:** `pnpm db:start`, `pnpm test:db`, `pnpm test:e2e` (local settings only, see step 1), `pnpm db:types`
- [ ] **Backups:** decide how often; the free plan makes none
- [ ] Delete the then empty `Claude outputs` folder
- [ ] Open `docs/` as an Obsidian vault and start at `knowledge-base/StackBoard`
- [ ] Choose a licence; take portfolio screenshots only after step 5 passes
