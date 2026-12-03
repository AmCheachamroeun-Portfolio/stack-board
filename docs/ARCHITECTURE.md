# Architecture

In plain words: your browser talks to Supabase directly for almost everything, and Supabase checks every request
against rules stored in the database. A small server layer handles the few jobs that need a secret key.

## Why this shape

- **Single-page app (`ssr: false`).** StackBoard is private, signed-in software. There is nothing for search engines to
  read, and rendering in one place avoids a second copy of the session logic.
- **No separate API server.** PostgreSQL functions give transactions, and row level security (RLS) gives
  authorization. Adding another backend would repeat both.
- **Nitro only where a browser cannot be trusted**: sending invitation email, deleting an account, and daily
  maintenance.

## Folders

```text
app/            the Vue application
  components/   interface pieces, grouped by area (ui, common, board, tasks, ...)
  composables/  shared behaviour (database client, realtime, theme, shortcuts)
  features/     data access per domain: queries, mutations, cache helpers
  pages/        routes
  stores/       Pinia, for interface state only
server/         Nitro routes and server-only helpers
shared/         code used by both sides: schemas, types, pure logic
supabase/       migrations, seed data, database tests, local config
tests/          unit, integration and browser tests
```

Components in `app/components` are auto-imported. Modules in `app/features` are imported explicitly, so it is visible
where data comes from.

## Where state lives

| Kind                                           | Owner                           |
| ---------------------------------------------- | ------------------------------- |
| Anything stored in the database                | TanStack Vue Query cache        |
| Sidebar, view filters, sort, collapsed columns | Pinia (`app/stores/ui.ts`)      |
| Open task, tabs                                | The URL, so links can be shared |
| Theme                                          | Nuxt Color Mode                 |

The cache is cleared when the signed-in account changes.

## Reading data

Screens that need many related rows call one database function that returns one JSON document (`get_context`,
`get_board`, `get_task`, `get_home`, `get_my_tasks`, `get_analytics`). This avoids chains of requests and one query per
card. These read functions run with the caller's own permissions, so RLS still applies to every table.

## Sign-in

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as Supabase Auth
  participant D as PostgreSQL
  U->>A: sign up or sign in
  A->>D: new user row
  D->>D: trigger creates profile, preferences, personal workspace
  A-->>U: session (stored in a cookie)
  U->>D: get_context()
  D-->>U: profile, preferences, workspaces and roles
```

- Verification, password reset and OAuth links return to `/confirm`, which forwards to a safe in-app path only.
- The sign-in page asks the Auth server which OAuth providers are enabled, and shows only those buttons.
- Signed-out visitors are redirected to `/login`; the intended page is remembered.

## Moving a card

Nothing is written while you drag. On release, one request describes the intent ("put this card in that column, before
that card").

```mermaid
sequenceDiagram
  participant U as Person
  participant C as Query cache
  participant D as move_task()
  participant P as Other viewers
  U->>C: drop card
  C->>C: move it immediately (optimistic)
  C->>D: task, column, card to place it before
  D->>D: check permission, lock column, compute rank
  alt accepted
    D-->>C: stored row
    D-->>P: change event
  else refused or offline
    D-->>C: error
    C->>C: put the card back and explain
  end
```

Cards are ordered by a decimal `position`. Inserting between two cards takes the midpoint; when the gap becomes too
small the server renumbers that column. Writes to one board are queued in order, so quick consecutive moves cannot
overtake each other.

Keyboard users move a focused card with `Alt+Shift+Arrow`; menus offer the same actions.

## Live updates and presence

Each open project joins one private channel named `project:{id}`.

```mermaid
flowchart LR
  W[Someone saves a change] --> DB[(PostgreSQL)]
  DB -->|postgres_changes, filtered by RLS| CH[channel project:id]
  W -->|broadcast: refresh| CH
  CH --> V[Other viewers]
  V -->|patch one card or refetch| UI[Board updates]
```

- Task updates that carry a newer `version` are patched straight into the cache; older or repeated events are ignored.
- Other changes trigger a refetch, debounced so a burst causes one request.
- Deletions and join-table changes cannot be filtered per project by Postgres Changes, so the writer also sends a
  "refresh" broadcast. Broadcasts carry no data.
- Presence lists who has the project open.
- After a dropped connection the board refetches. The channel is removed when you leave the project. There is no
  polling.

## Editing text safely

Titles and descriptions carry a `content_version`. A save only succeeds if the version you started from is still
current, so one person cannot silently overwrite another. The panel also warns before discarding unsaved text.

## Server routes

| Route                       | Who may call it                  | Purpose                                                      |
| --------------------------- | -------------------------------- | ------------------------------------------------------------ |
| `GET /api/capabilities`     | Anyone                           | Says whether email and account deletion are set up           |
| `POST /api/invitations`     | Signed in, same origin           | Creates an invitation as the caller, emails it if configured |
| `POST /api/account/delete`  | Signed in, same origin           | Deletes the caller's account                                 |
| `GET /api/cron/maintenance` | Scheduler with the shared secret | Deadline notices, file cleanup, email digests                |

## Errors

`app/utils/errors.ts` turns failures into readable sentences; raw database text is not shown. Failed writes surface as a
toast from one central place, and optimistic changes roll back.
