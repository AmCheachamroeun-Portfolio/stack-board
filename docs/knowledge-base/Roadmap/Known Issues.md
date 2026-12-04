# Known Issues

- Milestones, project status and workload need three new migrations; until then they are unavailable.
- Time lists are cut without saying so: a task shows its latest 100 entries, **My time** at most 1000 for a week, and
  the project report works from the 100 tasks with most time and lists 10. Totals include everything.
- Milestones are not copied with a duplicated project or to the next occurrence of a repeating task, and do not update
  live. Workload does not update live and its speed was not measured.
- One browser test of follower notices failed once in a full run and then passed repeatedly.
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
- Upload content checks are browser-side only.
- Server rate limits do not coordinate between instances.
- English only; no offline mode; no error tracking; no accessibility audit.

Related: [AUDIT](../../AUDIT.md) · [[Roadmap/Improvement Roadmap|Improvement Roadmap]]
