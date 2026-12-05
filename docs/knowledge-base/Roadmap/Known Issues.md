# Known Issues

- See [[Roadmap/Current Status#Expansion from 5dea0ec|Expansion from 5dea0ec]] for the current feature status
  and exact remaining scope. The expansion migrations are pending on hosted Supabase unless applied separately.
- New note revisions and audit records start at migration installation. Graphify extraction is code-only.
- Expanded Khmer labels need native-speaker proofreading. The new screens and database changes have only been
  reviewed statically.

- The productivity SQL is pending on the hosted project. Check whether the four earlier milestone, availability,
  project list and attachment migrations are also pending. See [[Roadmap/Current Status|Current Status]].
- Applying the attachment migration before deploying the new code leaves new uploads visible only to their uploader
  until the new code checks them.
- File checks compare name, declared type, size and first bytes. They do not scan for malware.
- A file whose check could not run stays "not checked" until someone presses **Check again** or the daily job runs.
- The continuation used static source review. Browser interactions and visual layout remain to be checked.
- Live workload updates are untested against any Realtime server.
- Capacity changes reach other open Workload pages through a broadcast message; a change made outside the app shows on
  the next visit.
- Task time shows the latest 100 entries and project time lists up to 100 tasks. With the new personal time
  pagination migration, personal history can be browsed in 100-entry pages, and CSV can export up to 10,000
  entries per week. Older databases retain the earlier capped personal history and report behavior.
- Running timers on the overview refresh when the page is opened or the window regains focus.
- One browser test of follower notices failed once in an earlier full run and then passed repeatedly.
- A long-running timer is flagged in the interface and stays running until stopped. Correct the entry as needed.
- A timer started on another device appears when the window gets focus again.
- Tasks created before followers existed have none until someone follows them.
- Database types for newer tables and functions were written by hand.
- CI and Dependabot are inactive until the files are moved from `Claude outputs/` into `.github/`.
- The board fix is covered locally, not by tests against real Supabase.
- Slow cloud requests (1.1–1.3 s) have not been re-measured.
- Sign-in on the slow test profile was not faster, possibly slightly slower.
- Your own assignee, label, checklist or dependency changes trigger a second small refresh.
- All unarchived tasks load with a board.
- The timeline is untested on real Supabase, Safari, physical phones and very large projects; touch cannot drag bars.
- Server rate limits do not coordinate between instances.
- Khmer UI copy needs native review. User content and some database or operating-system messages appear in their original language.
- Installed mode has an offline shell. Tasks, synchronization and editing need a connection.
- Scheduled reminders and due-date automation depend on database cron for timely delivery. The maintenance fallback
  runs on the existing schedule. A move preview runs the transactional move and rolls it back, so a large selection
  can briefly contend with live edits.
- Anyone in the workspace can see its saved templates. Source descriptions require explicit selection.
  Names, checklist text and values included with starter tasks can contain information a manager should review.
- Changing language refreshes the view. Finish editing any unsaved form before changing language.
- Move history and files follow the task. Existing signed attachment URLs remain valid until they expire.
- Workspace Roadmap shows up to 500 matching tasks at a time. Timeline dragging uses a pointer with keyboard support.
- A very large Kanban column initially renders 60 cards. Reveal the rest before placing a card after the final task.
- Error tracking and an accessibility audit remain open.

Related: [AUDIT](../../AUDIT.md) · [[Roadmap/Improvement Roadmap|Improvement Roadmap]]
