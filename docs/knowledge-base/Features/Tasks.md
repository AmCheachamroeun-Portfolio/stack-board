# Tasks

Side panel with its own link: rich text, assignees, labels, priority, type, dates, estimates, subtasks, checklists,
dependencies, attachments, comments and activity. Cards move by mouse, touch, menu or keyboard.

- **Repeating tasks:** daily, weekly or monthly. Completing one creates the next, once, in the rule's time zone.
- **Attachments:** checked on the server before others can open them. See [Files](../../SECURITY.md#files).
- **Safe editing:** a stale save of a title or description is refused instead of overwriting.
- **Subtask progress** shows on the parent card.
- **Development:** pasted GitHub links on a task. Nothing is read from GitHub.
- **Task templates:** for one project or a whole workspace; hold title, description, priority, type, estimate, labels,
  checklist and subtasks. Never comments, history, time, files, links, people or dates.
- **Followers:** see [[Features/Notifications|Notifications]]. **Time:** see [[Features/Time Tracking|Time Tracking]].
- **Moving cards:** each draggable item is a plain element owned by the board, and edits still saving are layered over
  server data. History: [[Engineering/Kanban Duplicate Cards|Kanban Duplicate Cards]].

Related: [Moving a card](../../ARCHITECTURE.md#moving-a-card) ·
[Refreshing after a change](../../ARCHITECTURE.md#refreshing-after-a-change) · [[Features/Collaboration|Collaboration]]
