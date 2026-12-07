# Studio North demo data

Studio North is a fictional product and engineering team. Maya Chen leads platform work, Dara Kim reviews backend and releases, Sam Okafor works on interfaces and verification, and Lena Ortiz leads product design. The local seed uses the four fictional accounts that `supabase/seed.sql` already creates. Dates are relative to the date the demo seed runs.

| Project                     | Health   | Example work                                                                          |
| --------------------------- | -------- | ------------------------------------------------------------------------------------- |
| Atlas — SaaS Platform       | On track | Authentication, dashboard queries, onboarding, Kanban synchronization, release review |
| Nova — Mobile Application   | At risk  | Mobile navigation, offline onboarding, device test results                            |
| Horizon — Design System     | On track | Semantic tokens, keyboard interactions, form patterns                                 |
| Orbit — Internal Operations | On hold  | Release permissions, incident handoff and rollout checklist                           |

## Re-create locally

Use a throwaway Supabase workdir. Copy the repository’s `supabase/migrations/`, `supabase/seed.sql` and `supabase/config.toml` into that workdir. Give the stack a unique project ID and change the local Supabase port prefix from `5432` to `5632` (or `5532`). Start it with `supabase --workdir <workdir> start`. The CLI issues credentials for that local stack. Configure a local app process with its URL and publishable key, and bind it to `127.0.0.1:43108` for the capture helper. Use the CLI’s loopback API address, `http://127.0.0.1:56321` or `http://127.0.0.1:55321`.

Pass `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_KEY` and `STACKBOARD_DEMO_PASSWORD` to the process. The password is the existing local development seed password documented in `supabase/seed.sql`. The seed uses authenticated clients and normal policies and RPCs. It checks for an existing workspace before writing. If a run stops midway, use a fresh disposable stack for a full replay.

```bash
node projects/stack-board/sources/demo/stack-board-seed.mjs > /tmp/stack-board-studio-north.json
node projects/stack-board/sources/demo/stack-board-capture.mjs /tmp/stack-board-studio-north.json screenshots
```

Keep generated Supabase credentials and the temporary environment outside the portfolio folder. The seed accepts loopback instances on the specified demo ports.

## Data and manual recreation

1. Create Studio North and invite controlled demo accounts only if an authorized demo environment is available. Set Maya as owner, Dara as admin, Sam and Lena as members. Add the four workspace-visible projects, with Atlas configured for sprints. Use the project descriptions and health notes from the seed.
2. Create Atlas milestones **Private beta** and **Public launch**, about two and three weeks ahead. Use the default Backlog, To Do, In Progress, In Review and Done columns. Add the three sprint windows from the seed and leave Sprint 02 active. Give historical work its completed sprint and move work through the real board so the application records appropriate activity.
3. Use the task names, relative dates, estimates, priorities, labels, story points and assignees in the seed. Set the **Release track** text field on **Optimize dashboard API queries**, add the release context, checklist, two subtasks and comments, and link it to the **Workspace launch** epic. Make it block **Review accessibility compliance** and relate it to **Resolve Kanban synchronization issue**.
4. Log time through task time tracking, including multiple dates in the same reporting week where possible. In Workload, add realistic capacity overrides if needed. Use time entries from the seeded assignments and keep estimated effort consistent with sprint scope.
5. Request approval on **Design onboarding experience** from Dara. Set a reminder for the **Private beta** review task and a weekly rule on **Schedule weekly release review**. Create **Validate self-serve onboarding**, the **Release handoff** note, the **Notify assignees when review starts** rule and the two templates from the seed. Exercise normal comments, task movement and invitation acceptance to populate activity and inbox.
6. For a GitHub development-link example, use a real, authorized repository, issue, pull request, commit or branch that you intend viewers to see. The fictional projects have no connected GitHub repository or external development activity. Fictional content should never be represented as real client work.

The seed’s development-link example points to the real StackBoard source repository as a reference implementation. It is not presented as an Atlas repository or a simulated external integration.

## Capture state notes

The [capture plan](stack-board-capture-plan.json) maps all original filenames to actual app routes. Use Atlas’s project
ID in `{atlas}` and the query-optimization task’s ID in `{task}`. The featured Kanban and dark Kanban use the collapsed
sidebar. The mobile board is scrolled to In Progress. For the remaining special states, select Priority swimlanes, choose
Sprint burnup in Analytics, scroll to Tracked time or Automation when called for, open Release handoff in Notes, and switch
mobile 06 to Khmer. Keep other screenshots in English and light theme.

If you need an existing screenshot original for the cover renderer, restore its member from the [media archive](../../README.md#media-archive). The cover renderer reads `projects/stack-board/public/screenshots/desktop/stack-board-05-kanban-board.png`.
