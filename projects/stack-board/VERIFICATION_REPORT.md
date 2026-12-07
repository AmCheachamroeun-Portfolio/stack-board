# StackBoard final verification

**7 December 2026 · Am Cheachamroeun**

## Application readiness

**Ready for a recorded portfolio demonstration on the verified local build.** The Vercel public entry point returned HTTP 200. Authenticated Vercel behavior, hosted migrations and external integrations still need the owner’s release checks.

Verification started on a clean `main` aligned with the local `origin/main` reference at `06b6c388a33ca4eead5ee9749d27c449779e8eb9` (`06b6c38 migration`). The working tree now contains the portfolio package, knowledge-base updates, the search migration and targeted application and test corrections. The requested formatting pass touched previously unformatted source and documentation. The duration and feature status refer to this working tree. No release or repository history was changed.

### Stabilization review

| Area                            | Evidence                                                                                                                                                                                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Advanced recurrence migration   | `06b6c38` already corrected the function’s grant and revoke signatures. The migration applied on isolated PostgreSQL 17. The advanced recurrence configuration RPC ran during the demo seed and the browser opened the existing rule’s settings.                                                                          |
| Recurrence panel                | Applied the cancellation signal before reducing the query to a single row, and matched the select component’s event contract. This removed type errors and a runtime failure when opening settings for an existing recurring task.                                                                                        |
| Analytics and activity          | Replaced timestamp-derived cache keys with stable project keys and explicit invalidation on committed changes, peer updates and project-level actions. Added invalidation for the status change that writes a new activity entry. Two browser sessions verified updated analytics and recent activity after a saved move. |
| Archived project search         | `20261205100000_active_workspace_search.sql` was missing initially. Added it, verified matching task search before and after archival, and checked a rollback and reapply of the function in a transaction.                                                                                                               |
| Date clock                      | Shared one minute timer for local-date consumers and updated the date ref only when the local date changes. This removes per-component polling. No performance benchmark was run.                                                                                                                                         |
| CSV RPC types                   | The database has a legacy three-argument form and a four-argument custom-field form. The TypeScript contract and signature test now represent both named-argument forms.                                                                                                                                                  |
| Test contracts and presentation | Updated the stale home query key and the RPC test’s argument resolution. Aligned the SQL attachment fixture with local Storage metadata and fixed rendered spacing for the Kanban limit and subtask labels.                                                                                                               |
| Previous fixes                  | Source review checked optimistic sequencing, targeted cache merges, realtime catch-up, project permissions and existing task, time and timeline paths. The final browser run passed all scenarios. The repeated and filtered Kanban checks use a stable pointer target after the card animation.                          |

### Current checks

| Check                 | Result                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript            | Passed with a loopback Supabase URL and a build-only placeholder key.                                                                                   |
| ESLint                | Passed.                                                                                                                                                 |
| Prettier              | Passed after applying the repository formatter.                                                                                                         |
| Vitest unit           | **248 passed** across 28 files.                                                                                                                         |
| Nitro integration     | **10 passed** against the real Nitro server on loopback with a closed local Supabase port. Tests cover the server route contracts in the current suite. |
| Production build      | Passed. The resulting Nitro application was used for browser verification and final gallery captures.                                                   |
| pnpm dependency audit | The registry reported no known vulnerabilities for the existing lockfile.                                                                               |
| PostgreSQL migrations | **57 applied** on fresh local Supabase PostgreSQL 17. The migration ledger was recreated on the disposable stacks.                                      |
| PostgreSQL assertions | **428 passed** across 16 pgTAP files on real local Supabase, including Storage metadata and the archive-search regression.                              |
| Rollback and reapply  | **1 scoped check** for the new search function. The transaction reverted after verifying the original and corrected definitions.                        |
| Playwright discovery  | **71 scenarios** across 17 files.                                                                                                                       |
| Playwright execution  | **71 of 71 passed** on the final production build and a freshly seeded disposable Supabase stack. Chromium, one worker.                                 |
| Performance           | No fresh benchmark. Earlier baselines and their environments are documented separately.                                                                 |

The initial default-port browser attempt encountered a pre-existing app listener that pointed at a remote Auth service. Recorded login and signup requests were rejected with HTTP 400. The run was stopped and all reported browser results come from explicitly isolated loopback services. The media browser also blocked requests to non-loopback destinations.

### Historical results supplied with the brief

The earlier round reported **250 unit tests**, **11 Nitro integration tests**, **463 PostgreSQL assertions**, **57 applied migrations**, **25 rollback/reapply checks**, and passing lint, TypeScript and production build. It discovered **71 browser scenarios** without executing them. These are historical reports from a different working tree or environment. The checkout’s older [verification history](../../docs/VERIFICATION.md) and [performance notes](../../docs/PERFORMANCE.md) provide additional earlier results with their own scope.

### Coverage and remaining limits

| Feature area                            | Current evidence and remaining live check                                                                                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication and workspace navigation | Local email/password, signup, session transitions and route protections exercised. Hosted OAuth, email confirmation and provider settings still require verification.                     |
| Projects, Kanban and tasks              | Local project creation, permissions, movements, task details, CSV, milestones, templates, approvals data and recurrence paths exercised through a mixture of browser, SQL and demo setup. |
| Timeline, Calendar and sprints          | Populated local routes captured. Existing browser scenarios cover schedule movement, calendar deadlines and sprint transitions.                                                           |
| Analytics, workload and time            | Populated local screens captured. Tests and signed-in reads cover project reports, time entry behavior and workload against capacity.                                                     |
| Responsive layout and themes            | Actual 1440 × 900 and 390 × 844 views captured in Chromium, including dark and Khmer. Verify Safari, physical touch and hosted font behavior separately.                                  |
| Hosted services                         | Confirm Vercel commit and migrations, OAuth, cross-account Realtime, verified uploads, Resend and scheduled maintenance.                                                                  |

## Portfolio media

| Deliverable                     | Status                | Verified attributes                                                                                                                                                             |
| ------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 24 desktop screenshots          | Completed             | Actual app at 1440 × 900 CSS pixels, 2880 × 1800 PNG originals and 1920 × 1200 delivery WebP.                                                                                   |
| 6 mobile screenshots            | Completed             | Actual app at 390 × 844 CSS pixels, 780 × 1688 PNG originals and WebP delivery. Includes Khmer.                                                                                 |
| 1 product demo                  | Completed             | Actual app interactions, 81.60 seconds, 1920 × 1080, 30 FPS, H.264 MP4. The edit script is in `sources/video/`, with raw clips in the [media archive](README.md#media-archive). |
| 1 demo video poster             | Completed             | 1920 × 1080 lossless WebP from the original Kanban recording. The decoded WebP matches the decoded source frame pixel for pixel.                                                |
| 1 project cover                 | Completed             | 1920 × 1080 WebP based on the actual Kanban screenshot. Editable renderer in `sources/cover/`.                                                                                  |
| 4 technical diagrams            | Completed             | SVG with editable render source. Verified against the Nuxt config, Nitro routes, project channel and database migrations.                                                       |
| 30 screenshot delivery variants | Completed             | WebP optimized for delivery while preserving PNG originals.                                                                                                                     |
| Studio North                    | Completed locally     | Fictional four-project workspace seeded through normal authenticated application operations. The repeatable script and manual data guide are included.                          |
| Upload and portfolio transfer   | Completed             | The portfolio uses verified Cloudinary delivery URLs.                                                                                                                           |
| Graphify and Obsidian           | Updated documentation | Obsidian notes and the local Graphify report point to this pass. Graph data and HTML retain the earlier snapshot because the Graphify CLI is unavailable.                       |

The [manifest](ASSET_MANIFEST.json) lists the 36 originally requested visuals and the demo poster individually, with file size, dimensions, status and alt text. PNG and WebP files were decoded, the SVGs were rendered and the MP4 was decoded and sampled. Screens were reviewed for visible errors, clipped UI and private data. Horizontal navigation within the Kanban board and similar scrollable components is the application’s existing behavior. The screenshots and video contain fictional workspace data. The cover uses a captured product screen.

## Remaining actions

1. Review the local changes and confirm the hosted migration and deployment state through your release workflow.
2. Run the authenticated Vercel checks in [Manual tasks](../../docs/MANUAL_TASKS.md).
