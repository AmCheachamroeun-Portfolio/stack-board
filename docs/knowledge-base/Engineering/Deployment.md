# Deployment

Vercel serves the app; Supabase holds data. Order for a release: back up, apply migrations with `--remote`, check,
then deploy the code. Nothing is applied or deployed automatically from this work.

- Steps and rollback: [DEPLOYMENT](../../DEPLOYMENT.md)
- Your checklist: [MANUAL_TASKS](../../MANUAL_TASKS.md)
- Related: [[Roadmap/Current Status|Current Status]]
