# Current Status

4 December 2026. This note follows the original six-phase StackBoard prompt and describes the working tree based on
`cdf35eb`. Status is based on static source review. [VERIFICATION](../../VERIFICATION.md) records earlier checks
against a separate revision.

## Feature status

| Phase | Requirement | Source status |
| --- | --- | --- |
| 1 — Project Planning | Team workload and capacity | Existing capacity, working days, holidays, leave and realtime are retained. The handoff adds underallocation, logged-versus-estimated effort and usable filters. This review reduced repeated work in the planner and made preset periods follow the local date. |
| 1 — Project Planning | Milestones | Existing edit, assignment, progress, filtering and grouping are retained across Board, List, Timeline and Overview. The pending move and template functions remap milestones within the destination project. |
| 1 — Project Planning | Overview and health | Existing health, completion, deadlines, activity, milestone progress and workload remain wired to project data. This review added a list of the first five pending approvals. |
| 1 — Project Planning | Custom task fields | The handoff adds text, number, date, single select, multi select, checkbox and URL fields, including visibility, reordering, sort, filters and task values. This review fixed JSON type validation, field error translation, Khmer number input and move reporting for unmatched options. |
| 2 — Task Management | Cross-project movement | The handoff adds a preview and atomic same-workspace move. This review hardened concurrent edits and permission checks, kept moved notification links consistent, stopped inaccessible running timers and preserved labels and fields on recurring tasks completed by a move. |
| 2 — Task Management | Advanced bulk actions | The handoff extends selection and batch writes. Common and advanced actions now use the same source-scoped batch RPC, with the earlier contract available on unmigrated databases. Delete is confirmed and restricted to creators and project managers. |
| 2 — Task Management | Reminders | The handoff adds private one-time and deadline-relative reminders, account defaults and inbox delivery. This review preserved saved zones during edits, guarded DST input and tightened duplicate delivery and concurrent due-date changes. |
| 2 — Task Management | Approvals | The handoff adds requests, comments, decisions, rejection and resubmission, activity and notices. This review coordinated locks with moves and removed pending reviewers when role, membership or project visibility changes take away approval permission. |
| 3 — Personal Productivity | Recently viewed tasks | The handoff tracks per-user views and returns accessible, unarchived tasks. This review serialized history pruning for simultaneous opens. |
| 3 — Personal Productivity | Customizable dashboard | The handoff adds visibility, ordering and two responsive columns with account persistence. This review serialized preference writes and isolated queued saves by account. |
| 3 — Personal Productivity | Workspace Timeline | The handoff adds Roadmap with project, assignee, status, priority and milestone filters, date navigation, windowed rows and pointer and keyboard editing. This review scoped placeholder data and rollback and made the Today control follow the local date. |
| 3 — Personal Productivity | Personal weekly summary | The handoff adds personal completed, assigned, overdue, upcoming, time and activity data. This review made the comparison week use local midnight boundaries and updated date and number presentation. |
| 3 — Personal Productivity | Custom project templates | The handoff adds workspace snapshots and new-project creation, with new IDs for copied records. This review made descriptions opt-in and removed mention identities from rich text and derived search text. Existing task templates use their original helpers and RPC. |
| 4 — Advanced Functionality | Workflow automation | The handoff adds the five triggers, conditions, actions and run history. This review checks the current task and due date under lock before claiming a scheduled run. Normalized actions and notification deduplication complement the existing recursion guards. |
| 4 — Advanced Functionality | PWA installation | The handoff includes a standalone manifest, icons, update handling and an offline screen. This review restricted cached build assets and excluded redirected, private and no-store responses. |
| 4 — Advanced Functionality | English and Khmer | The handoff translates the interface and adds switchers, local and account preferences and Khmer layout styles. This review added numerals and duration input, translated new database validation and localized optional email digests per recipient. The dictionary contains 1,783 unique keys with matching distinct placeholder names. |
| 5 — Engineering | Time tracking | Existing database enforcement of one active timer is retained. The handoff improves history, CSV and cap notices. This review added full weekly totals with bounded detail and preserved running-time behavior across moves. |
| 5 — Engineering | Maintainability and contracts | Task-template helpers, old RPC contracts and existing tests remain. The review synchronized database relationships, localized validation, and scoped stale mutations and cache updates. |
| 5 — Engineering | Attachment security | Existing user and project checks, uploader ownership, type and size verification, rate limits and cleanup remain. The review checked compare-and-set writes and made a losing verification re-read the authoritative outcome before any object cleanup. |
| 5 — Engineering | Performance | The handoff adds capped board rendering, timeline windows, filtered reads and batch operations. This review reduced repeated Kanban and workload scans, paged weekly time rendering and bounded report payloads. |
| 5 — Engineering | Realtime | Existing private project and workspace channels remain. This review serialized channel replacement, ignored stale callbacks, caught up after disconnects and refreshed inbox lists on insert and update. |
| 6 — Product and UI | Design system, responsive layout and accessibility | The handoff preserves light and dark themes, glass surfaces, typography and motion settings and adds responsive controls, touch targets and labels. This review refined new dialogs and Khmer data formatting. Visual, keyboard, touch and assistive-technology behavior require manual verification. |

See [[Roadmap/Known Issues|Known Issues]] for remaining technical limitations and
[MANUAL_TASKS](../../MANUAL_TASKS.md) for configuration and manual checks. The
[deployment ledger](../../DEPLOYMENT.md#updating-the-hosted-database) contains the migration and rollback order.
