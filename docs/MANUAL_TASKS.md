# Manual tasks

Things that need your accounts or your decision. Nothing here has been done for you, and no real keys are in the code.

## First: verify locally

- [ ] Start Docker, follow [LOCAL_SETUP.md](LOCAL_SETUP.md)
- [ ] `pnpm test:db` passes on real Supabase
- [ ] `pnpm build && pnpm exec playwright install chromium && pnpm test:e2e` passes
- [ ] Open one board in two browsers and watch changes and presence arrive
- [ ] Upload and download an attachment
- [ ] `pnpm db:types` and confirm `pnpm typecheck` still passes

## GitHub

- [ ] Place the two GitHub files, supplied separately: `.github/workflows/ci.yml` and `.github/dependabot.yml`
- [ ] Create the repository `stack-board` and push
- [ ] Confirm all three CI jobs pass on the first run
- [ ] Protect `main` (Settings → Branches or Rules): require a pull request, require the checks
      "Lint, types, tests, build", "Migrations and row level security" and "End-to-end (local Supabase)", require the
      branch to be up to date, block force pushes and deletion
- [ ] Enable Dependabot alerts and secret scanning with push protection

Dependabot opens pull requests; nothing merges automatically.

## Supabase (production)

- [ ] Create the project and run `supabase db push` ([DEPLOYMENT.md](DEPLOYMENT.md))
- [ ] Turn email confirmation on; set the password rules
- [ ] Set the Site URL and redirect URLs
- [ ] Configure custom SMTP and review the email templates
- [ ] Turn off public realtime channel access
- [ ] Check that the `attachments` bucket is private
- [ ] Confirm the `stackboard-deadlines` job exists (Integrations → Cron)
- [ ] Decide how you will back up (not automatic on the free plan)

## Sign-in providers (optional)

- [ ] Google: OAuth client, callback `https://<ref>.supabase.co/auth/v1/callback`
- [ ] GitHub: OAuth app, same callback
- [ ] Enable them in Supabase; their buttons then appear by themselves

## Email (optional)

- [ ] Create a Resend account and verify a sending domain
- [ ] Set `NUXT_RESEND_API_KEY` and `NUXT_EMAIL_FROM`
- [ ] Send yourself an invitation and check it arrives

## Vercel

- [ ] Import the repository and set the environment variables
- [ ] Deploy, then run the checks in [DEPLOYMENT.md](DEPLOYMENT.md#3-check-the-deployment)
- [ ] Confirm the daily cron run succeeds in the Vercel logs

## Later

- [ ] Portfolio screenshots and video, once you are happy with the verified app
- [ ] Choose a licence if the repository will be public
