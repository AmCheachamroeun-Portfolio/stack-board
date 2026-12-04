# Architecture Decisions

| Decision                                  | Why                                                      | Cost                                       |
| ----------------------------------------- | -------------------------------------------------------- | ------------------------------------------ |
| Single-page app, no server rendering      | Private app; one place handles the session               | First load depends on JavaScript           |
| No separate API server                    | Database functions and RLS already give rules and safety | Business logic lives in SQL                |
| Server state only in Vue Query            | One source of truth                                      | Cache keys must be kept consistent         |
| Set-based read policies                   | Per-row permission functions were the main read cost     | Two forms of the same rule to keep in step |
| `get_task_cards` instead of board reloads | Far less data per edit                                   | A merge step, with full reload as fallback |
| Repeats created by a database trigger     | Exactly once, whoever completes the task                 | No future occurrences visible in advance   |
| CSV import as one database function       | All or nothing, same permission checks                   | 200 rows per import                        |
| Content checks of uploads in the browser  | Files go straight to storage                             | Not a defence against a hostile client     |
| Draggable list items are plain elements   | The drag library moves them; Vue must own the same node  | One wrapper element per card               |
| No Redis, queues or other paid services   | Stay within free plans                                   | Server rate limits are per instance        |
| GitHub links are pasted, not synced       | No GitHub App, token or webhook to secure                | A link never shows its status              |
| A timer is one row with a start time      | No writes or polling while it runs                       | Other devices catch up on focus            |
| Task templates use typed columns          | A stored template can always be applied                  | New task fields must be added to it        |
| Followers join the existing notices       | One notice per person, whatever the reason               | Busy followers rely on the settings        |
| All cache keys in one file                | A mistyped key is a type error, not stale data           | One more file to edit per new query        |

Related: [[Architecture/System|System]]
