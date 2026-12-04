# Known Issues

- The newest work needs four new migrations; until they are applied, holidays, leave kinds, status on project lists,
  milestone choice on import and templates, and server-side file checks are unavailable.
- Applying the attachment migration before deploying the new code leaves new uploads visible only to their uploader
  until the new code checks them.
- File checks compare name, declared type, size and first bytes. They do not scan for malware.
- A file whose check could not run stays "not checked" until someone presses **Check again** or the daily job runs.
- No browser test was run for the newest work, and none of its screens has been looked at.
- Live workload updates are untested against any Realtime server.
- Capacity changes reach other open Workload pages through a broadcast message; a change made outside the app shows on
  the next visit.
- Time lists are cut without saying so: a task shows its latest 100 entries, **My time** at most 1000 for a week, and
  the project report works from the 100 tasks with most time and lists 10. Totals include everything.
- Running timers on the overview refresh when the page is opened or the window regains focus.
- One browser test of follower notices failed once in an earlier full run and then passed repeatedly.
- A forgotten timer keeps counting until stopped; correct the entry afterwards.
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
- English only; no offline mode; no error tracking; no accessibility audit.

Related: [AUDIT](../../AUDIT.md) · [[Roadmap/Improvement Roadmap|Improvement Roadmap]]
