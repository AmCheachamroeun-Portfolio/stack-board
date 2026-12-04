# Database Architecture

PostgreSQL on Supabase with row level security on every public table. Reads are `security invoker` functions that
return one JSON document per screen. Multi-step writes are `security definer` functions that check the caller first.
Triggers keep history, activity, notifications, repeats and cleanup consistent.

- Reference with diagram, rules, functions and migrations: [DATABASE](../../DATABASE.md)
- The [migration ledger](../../DEPLOYMENT.md#updating-the-hosted-database) records the ten pending productivity files
  and the four earlier files whose hosted status still needs confirmation.
- Custom-field values use typed validation and same-project foreign keys. Task moves and bulk edits are atomic.
- Reminders are private to their owner. Approvals retain decision history. Rule runs record outcomes and due-date claims
  prevent concurrent schedulers from running the same rule for a task and date twice.
- Storage: private `attachments` bucket, public `avatars` bucket.
- Realtime: one private channel per open project.

Related: [[Engineering/Security|Security]] · [[Engineering/Performance|Performance]]
