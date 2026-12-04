# Current Status

The one progress note. Update it when work finishes; detail lives in the linked documents.

4 December 2026. Work starting from commit `56e3e93`, not committed.

## Completed (Milestone A), checked locally

- **Milestones:** chosen in quick add, the new-task form and bulk actions; a table column; sorting and grouping, also
  in saved views; read from CSV imports (export already had them); copied and remapped when a project is duplicated;
  inherited by the next occurrence of a repeating task while the milestone is open; remembered by task templates.
- **Workload and team availability:** workspace holidays, personal leave and unavailability, a month view per person,
  live updates, over-capacity warning, tasks without an estimate listed, logged time against estimates.
- **Overview and lists:** status badges on Projects and Home; deadlines, two-week workload, estimate against logged
  time, running timers and recent GitHub links on the overview.
- **Attachments:** the server reads every new file and releases it only if its name, type, size and first bytes agree.

## Partly done

- **Browser tests:** two new ones are written (`tests/e2e/availability.spec.ts`) but **no browser test was run** for
  this work. Nothing of the new interface has been looked at in a browser.
- **Live updates:** built, but never exercised against real or imitated Realtime.

## Pending migrations (not applied to the hosted database)

In this order: `20261204140000_milestone_integration`, `20261204141000_team_availability`,
`20261204142000_project_list_health`, `20261204143000_attachment_verification`. See
[DEPLOYMENT](../../DEPLOYMENT.md#updating-the-hosted-database). Apply them and deploy close together.

## Verification

[VERIFICATION](../../VERIFICATION.md): lint, format, types, unit, server and database tests, build and audit passed.
Browser tests and real Supabase: not run.

## Deferred

- Custom project templates and moving tasks between projects do not exist yet, so milestones have nothing to join
  there. Pending approvals on the overview waits for approvals. Workload by custom field waits for custom fields.

## Next

Prove Milestone A in a browser and on real Supabase, then Milestone B
([[Roadmap/Improvement Roadmap|Improvement Roadmap]]).

Related: [IMPROVEMENTS](../../IMPROVEMENTS.md) · [MANUAL_TASKS](../../MANUAL_TASKS.md) ·
[[Roadmap/Known Issues|Known Issues]]
