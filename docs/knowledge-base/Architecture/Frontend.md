# Frontend

Nuxt 4 single-page app (`ssr: false`), Vue 3, strict TypeScript, Tailwind CSS 4, components on Reka UI.

## State

- Database data: TanStack Vue Query. Board writes run in order, one queue per board.
- Interface preferences: Pinia (`app/stores/ui.ts`).
- Open task and tabs: the URL.

## Where to look

| Concern                   | File                                                      |
| ------------------------- | --------------------------------------------------------- |
| Task writes and rollback  | `app/features/tasks/mutations.ts`                         |
| Card-level refresh        | `app/features/tasks/sync.ts`, `shared/utils/boardSync.ts` |
| Live updates and presence | `app/composables/useProjectChannel.ts`                    |
| Account recovery          | `shared/utils/account.ts`                                 |
| Readable error messages   | `app/utils/errors.ts`                                     |
| Dragging                  | `app/components/board/KanbanBoard.vue`                    |
| Cache keys                | `app/features/queryKeys.ts`                               |
| Timers and time reports   | `app/features/time/queries.ts`                            |
| Workload rules            | `shared/utils/workload.ts`                                |

## Loading

The editor, calendar, table, charts, command palette and dialogs load when needed. See [[Engineering/Performance|Performance]].

Related: [[Architecture/System|System]] · [DESIGN_SYSTEM](../../DESIGN_SYSTEM.md)
