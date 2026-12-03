# Local setup

This runs a complete private copy on your computer. Nothing touches a hosted database.

## What you need

| Tool                        | Version            | Why                                   |
| --------------------------- | ------------------ | ------------------------------------- |
| Node.js                     | 22.22.3+ or 24.15+ | Runs the app                          |
| pnpm                        | 10                 | Installs packages (`corepack enable`) |
| Docker Desktop (or similar) | recent             | Runs local Supabase                   |

The Supabase command line tool is installed with the project's packages.

## Steps

```bash
pnpm install
cp .env.example .env
pnpm db:start
```

`db:start` prints the local API URL and keys (print them again with `pnpm exec supabase status`). Put them in `.env`:

```ini
NUXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NUXT_PUBLIC_SUPABASE_KEY=<publishable or anon key>
NUXT_SUPABASE_SECRET_KEY=<secret or service_role key>
NUXT_CRON_SECRET=<any random string of at least 16 characters>
```

Then:

```bash
pnpm db:reset
pnpm dev
```

Open <http://localhost:3000>.

## Sample data

Password for all: `stackboard-dev`

| Email              | Role   |
| ------------------ | ------ |
| `maya@example.com` | Owner  |
| `dara@example.com` | Admin  |
| `sam@example.com`  | Member |
| `lena@example.com` | Viewer |

They share the "Riverside Labs" workspace, with the projects Field Notes App (uses sprints), Website Refresh and
Hiring Plan (restricted).

## Useful local addresses

| Address                  | What                                    |
| ------------------------ | --------------------------------------- |
| <http://localhost:54323> | Supabase Studio, to browse the database |
| <http://localhost:54324> | Captured email (verification, reset)    |

## Trying optional features

- **Google or GitHub sign-in:** create an OAuth app with callback `http://127.0.0.1:54321/auth/v1/callback`, put the ID
  and secret in `.env`, set `enabled = true` for that provider in `supabase/config.toml`, then run
  `pnpm exec supabase stop` and `pnpm db:start`.
- **Email invitations:** set `NUXT_RESEND_API_KEY` and `NUXT_EMAIL_FROM`.
- **Maintenance job:**
  `curl -H "Authorization: Bearer $NUXT_CRON_SECRET" http://localhost:3000/api/cron/maintenance`

## Without Docker

You can point `.env` at a separate hosted **development** Supabase project and apply the schema with
`pnpm exec supabase link` followed by `pnpm exec supabase db push --remote`. Do not load the sample data into a project real
people use.

The database tests alone can also run on a plain PostgreSQL 15+ with pgTAP installed: `pnpm test:db:plain`.

## Troubleshooting

| Symptom                                                | Fix                                                                                            |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| "Missing NUXT_PUBLIC_SUPABASE_URL" warning             | Fill in `.env`, then restart `pnpm dev`                                                        |
| Sign-in does not stick in Safari, or over a network IP | The session cookie is marked secure. Use `localhost` in Chrome or Firefox, or serve over HTTPS |
| `db:start` fails                                       | Check Docker is running and ports 54320–54324 are free                                         |
| Tables missing                                         | Run `pnpm db:reset`                                                                            |
