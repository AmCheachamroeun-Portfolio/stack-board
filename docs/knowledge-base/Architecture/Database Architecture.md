# Database Architecture

PostgreSQL on Supabase with row level security on every public table. Reads are `security invoker` functions that
return one JSON document per screen. Multi-step writes are `security definer` functions that check the caller first.
Triggers keep history, activity, notifications, repeats and cleanup consistent.

- Reference with diagram, rules, functions and migrations: [DATABASE](../../DATABASE.md)
- Sixteen migrations: seven applied to the hosted project; four from 3 December with unknown status; five from
  4 December waiting. See [[Engineering/Deployment|Deployment]].
- Storage: private `attachments` bucket, public `avatars` bucket.
- Realtime: one private channel per open project.

Related: [[Engineering/Security|Security]] · [[Engineering/Performance|Performance]]
