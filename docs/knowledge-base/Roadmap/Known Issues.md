# Known Issues

- GitHub links, time tracking, task templates and followers need new migrations; until then they are hidden, except the
  **Save as template…** menu item, which would show an error.
- A forgotten timer keeps counting until stopped; correct the entry afterwards.
- A timer started on another device appears when the window gets focus again.
- Tasks that already exist have no followers until someone follows them.
- Database types for the new tables were written by hand.
- CI and Dependabot are inactive until the files are moved from `Claude outputs/` into `.github/`.
- The board fix has not been tested against real Supabase, including its live updates.
- Slow cloud requests (1.1–1.3 s) have not been re-measured.
- Sign-in on the slow test profile was not faster, possibly slightly slower.
- Your own assignee, label, checklist or dependency changes trigger a second small refresh.
- All unarchived tasks load with a board.
- The timeline is untested on real Supabase, Safari, physical phones and very large projects; touch cannot drag bars.
- Upload content checks are browser-side only.
- Server rate limits do not coordinate between instances.
- English only; no offline mode; no error tracking; no accessibility audit.

Related: [AUDIT](../../AUDIT.md) · [[Roadmap/Improvement Roadmap|Improvement Roadmap]]
