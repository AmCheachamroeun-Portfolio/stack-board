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

## Feature expansion from b735b3d

This table records the implementation in this working tree against the attached brief. Static source review was
the verification for this round. Builds, linting, type checking, application and database runtime checks, tests, and
benchmarks are deferred.

| Brief | Status | Delivered or remaining |
| --- | --- | --- |
| Existing integrations (§4) | Improved, partial | Added project CSV field round trips, personal time paging, search integration, and backlog resync. Reminder and approval delivery, dashboard preferences, Roadmap, weekly totals, custom templates, automation history, and workload Realtime already have implementation paths. Their full integration audit is open. |
| Task types (§5) | Improved | Existing types retain creation, editing, filters, icons and task templates. Added atomic bulk type edits and task-type distribution on project Analytics. Workspace-defined types were optional and are absent. |
| Swimlanes (§6) | Newly implemented | Assignee, priority, epic, milestone and type grouping. Each card has one lane. The layout preference persists locally per project. Rows collapse, and each uses the existing column drop targets and keyboard actions. Change the grouping field in task details to move a card between lane categories. |
| Task relationships (§7) | Partial | Existing parents, children, dependencies and cycle checks remain. Relates-to, duplicate relationships, and authorized cross-project dependencies are open. |
| Description history (§8) | Newly implemented | Paginated versions, author where available, side-by-side rich-text comparison and confirmed restore. History is restricted to the project where it was recorded. Up to 100 snapshots per task are retained. |
| Recurrence (§9) | Partial | Existing completion-triggered daily, weekly and monthly rules with timezone support remain. Intervals, selected weekdays, pause/resume, end conditions and calendar scheduling are open. |
| Checklists and subtasks (§10) | Improved, partial | Added keyboard-accessible reordering and bulk completion/reopening. Progress and checklist template defaults already exist. Copy and conversion tools remain open. |
| Trash, recovery and undo (§11) | Partial | Archive, restore, an archive undo action and confirmed permanent deletion already exist. A deleted-items recovery area is open. |
| Sprints (§12) | Improved, partial | Existing planning, goals, backlog, explicit completion, carryover, story-point totals and burndown remain. Added sprint velocity from recorded completion totals and direct links from search. Burnup and retrospective notes remain open. |
| Workspace portfolio (§13) | Partial | Existing Projects, Roadmap, Workload and per-project Overview provide parts of this. A consolidated portfolio report remains open. |
| Project permissions (§14) | Improved, partial | Recheck membership on window focus and refresh dependent queries when the detected role or archive state changes. The new reads, exports and writes are constrained in PostgreSQL. A full permission consistency pass is open. |
| Internal request forms (§15) | Newly implemented | One configurable form per project. Managers set the defaults and required fields. Editors submit requests as real tasks. Submission IDs make retries reuse the original task. |
| Project notes (§16) | Newly implemented | Rich-text notes with authors, update times, project search and revision checks. Access comes from the project. |
| My Tasks (§17) | Improved | Added task-key search, priority and project filters, sorting, optional project grouping, quick creation assigned to the current user, and due-date and priority edits. The existing recent-completion window and My Tasks RPC result cap still apply. |
| Focus mode (§18) | Newly implemented | Task-panel focus keeps the description, checklist, subtasks and existing timer available. Completion uses the standard task action. |
| Global search (§19) | Improved, partial | Added authorized note, milestone and sprint results and links, recent items and session-only recent searches. Existing task and description search covers epics. Additional query filters are open. |
| Inbox and preferences (§20) | Improved, partial | Added read and category filters and cursor pagination. Existing mark-read controls and notification preferences remain. Project muting and notification grouping are open. |
| Analytics (§21) | Improved, partial | Added task-type distribution and recorded sprint velocity to existing throughput, workload and time/estimate figures. Cycle and lead time, overdue trend history and additional reporting filters remain open. |
| Time (§22) | Improved, partial | Personal time has project filtering and database pagination, with totals across all authorized matches. CSV fetches each page up to 10,000 entries. Shifted weeks are supported. Arbitrary dates, project-time paging, team timesheets, and task-level filtering are open. |
| Workspace export (§23) | Newly implemented | Owners and admins export an allowed dataset as CSV or structured JSON from workspace settings. Includes project, task, custom field definition/value, milestone, sprint, time and dependency data under existing RLS. The export is bounded to 5,000 rows and approximately 8 MiB per request sequence. |
| Workflow automation (§24) | Already implemented, partial review | Existing triggers, actions, loop guards, due-date scheduling, and execution history remain. This round did not extend the automation rules or finish their reliability audit. |
| GitHub development links (§25) | Already implemented | Manual repo, issue, pull request, commit, branch and release links are already supported. Automatic GitHub synchronization is an optional future enhancement that would require external setup. |
| Database and migrations (§26–27) | Improved | Nine new migrations are additive or replace an existing RPC signature without changing callers. Older migration files were preserved. Complete execution order and rollback consequences are in the [migration ledger](../../DEPLOYMENT.md#updating-the-hosted-database). |
| Attachment security (§28) | Existing, partial review | Existing authenticated verification and private storage path remain. Broader validation, concurrency and storage verification is open. |
| Realtime, board and performance (§29–31) | Improved, partial | Backlog resyncs after drag. Inbox and personal time page by stable cursors. Swimlanes reuse the board’s bounded card rendering and are shown in batches. Export reads are bounded. Broader Realtime, Timeline and large-workspace work is open. |
| Maintainability, pnpm, session (§32–34) | Improved, partial | Reused existing editors, task actions, TanStack Query, RLS, pnpm configuration and authentication. Added focus revalidation for workspace access. No dependency or provider changes. Full session and maintainability audits remain open. |
| Design, navigation, task details, responsiveness and accessibility (§35–39) | Improved, partial | New UI uses existing tokens and controls. Notes are accessed from project actions. Focus, checklist controls, board grouping, export and history have keyboard and accessible labels. Full responsive and accessibility verification is open. |
| Localization and PWA (§40–41) | Improved, partial | Added Khmer strings for changed screens. Proofread new Khmer wording, especially sprint velocity, field imports and exports. No PWA changes were needed for the new routes. A full PWA and localization audit remains open. |
| Quality and verification (§42–45) | Static review | Reviewed changed data flows, permissions, migration order and source diffs. Dedicated verification and the unfinished portions above remain open. |
| Architecture and delivery (§46–51) | Documented | Preserved the existing stack. See [[Architecture/System|System]] for Graphify and [Database](../../DATABASE.md) for storage and export rules. |
