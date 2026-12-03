# Deployment

Supabase holds the data; Vercel serves the app. The account-level steps are collected as a checklist in
[MANUAL_TASKS.md](MANUAL_TASKS.md). These instructions have not yet been run end to end against live accounts.

## 1. Supabase

1. Create a **new** project. Choose a region near your users (Singapore is closest to Cambodia).
2. Apply the schema:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <your-ref>
   pnpm exec supabase db push --dry-run   # read what will change
   pnpm exec supabase db push
   ```

   Never run `supabase db reset --linked`: it erases the hosted database. Do not pass `--include-seed`.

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

## Releasing a change

Apply new migrations (`db push --dry-run`, then `db push`) before deploying code that depends on them. Write migrations
that keep the previous version of the app working. To undo, add a new migration; keep a backup before risky changes.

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
