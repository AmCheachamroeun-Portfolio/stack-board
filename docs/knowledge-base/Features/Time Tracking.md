# Time Tracking

One running timer per person, enforced by the database, plus manual entries from 1 minute to 24 hours. Totals appear
on the task against its estimate, on **My time** (a week at a time) and in a project's analytics.

- Everyone who can see a project sees its time entries and notes. Only the author edits; managers may delete.
- Code: `app/features/time`, `app/components/time`, `app/pages/time.vue`, `shared/utils/time.ts`.
- Not built: approval, billing, export of time.

Reference: [Time tracking](../../ARCHITECTURE.md#time-tracking) · Related: [[Features/Tasks|Tasks]] ·
[[Engineering/Security|Security]]
