# Known Issues

- CI and Dependabot are inactive until the files move into `.github/`.
- The board fix has not been tested against real Supabase, including its live updates.
- Slow cloud requests (1.1–1.3 s) have not been re-measured.
- Sign-in on the slow test profile was not faster, possibly slightly slower.
- Your own assignee, label, checklist or dependency changes trigger a second small refresh.
- All unarchived tasks load with a board.
- Upload content checks are browser-side only.
- Server rate limits do not coordinate between instances.
- English only; no offline mode; no error tracking; no accessibility audit.

Related: [AUDIT](../../AUDIT.md) · [[Roadmap/Improvement Roadmap|Improvement Roadmap]]
