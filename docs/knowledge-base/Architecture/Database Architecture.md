# Database Architecture

PostgreSQL on Supabase with row level security on every public table. Reads are `security invoker` functions that
return one JSON document per screen. Multi-step writes are `security definer` functions that check the caller first.
Triggers keep history, activity, notifications, repeats and cleanup consistent.

- Reference with diagram, rules, functions and migrations: [DATABASE](../../DATABASE.md)
- Nineteen migrations: sixteen applied to the hosted project; three newer ones (milestones, project status,
  capacity) waiting. See [[Engineering/Deployment|Deployment]].
- Storage: private `attachments` bucket, public `avatars` bucket.
- Realtime: one private channel per open project.

Related: [[Engineering/Security|Security]] · [[Engineering/Performance|Performance]]
