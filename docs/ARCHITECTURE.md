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
where data comes from. Every cache key is built in `app/features/queryKeys.ts`.

## Where state lives

| Kind                                           | Owner                           |
| ---------------------------------------------- | ------------------------------- |
| Anything stored in the database                | TanStack Vue Query cache        |
| Sidebar, view filters, sort, collapsed columns | Pinia (`app/stores/ui.ts`)      |
| Open task, tabs                                | The URL, so links can be shared |
| Theme                                          | Nuxt Color Mode                 |

The cache is cleared when the signed-in account changes. If the session ends on its own, the open screen moves to the
sign-in page and remembers where you were.

## Reading data

Screens that need many related rows call one database function that returns one JSON document (`get_context`,
`get_board`, `get_task`, `get_home`, `get_my_tasks`, `get_analytics`). This avoids chains of requests and one query per
card. These read functions run with the caller's own permissions, so RLS still applies to every table.

## Refreshing after a change

In plain words: when one card changes, only that card is fetched again.

`features/tasks/sync.ts` collects the IDs that changed, from your own writes and from other people, and calls
`get_task_cards` once for the batch. `shared/utils/boardSync.ts` merges the answer into the cached board and never
replaces a card with an older version. It reloads the whole board for deletes, bulk edits, column changes,
reconnections, batches over 40 cards, or when the function is not installed.

## Timeline

In plain words: the timeline draws the tasks the board already loaded as bars on a calendar.

- It adds one request: the project's dependency pairs (`useDependencies`), to draw the connecting lines. They are
  re-read whenever tasks are refreshed.
- Dates are calendar days with no time. `shared/utils/timeline.ts` counts them as whole day numbers in UTC, so a time
  zone or daylight saving change cannot move a bar. "Today" is the viewer's own date.
- Dragging a bar previews the new dates and writes nothing until release, then sends one ordinary task update with the
  same optimistic change and rollback as the rest of the app. A start date can never pass the due date.
- Database permissions decide who may change dates; hiding the handles from viewers is only a convenience.
- Filters, sorting and grouping are the ones the other views use. With manual sorting, rows go from the earliest date.

## Milestones

In plain words: a milestone is a dated goal; its progress is counted from the tasks under it, never typed in.

- Milestones arrive with the board (`get_board`), and each task card carries `milestone_id`. Progress is worked out in
  the browser by `shared/utils/milestones.ts` from the tasks already loaded, so it adds no request and cannot go stale.
- Completion is marked by a person. A milestone with open tasks can be completed, after a confirmation.
- Only a task that is not archived counts. With no tasks there is no percentage. 100% is shown only when none is open.
- Dated milestones are marked on the project timeline (markers closer than 18 pixels are joined) and calendar. They
  are changed on the Milestones tab; dragging does not move them.
- Other open tabs and people are told through the project's broadcast channel; the table is not in the realtime
  publication.
- A task can only point at a milestone of its own project; the database refuses anything else. Quick add, the new-task
  form, bulk actions and CSV import offer open milestones only. Import matches by name and reports unknown ones.
- Duplicating a project copies milestones that are not archived (name, description and order; no dates, person or
  completion) and points the copied tasks at the copies.
- The next occurrence of a repeating task keeps the milestone only while it is open.
- A task template stores a milestone **name**. Creating from it uses the open milestone of that name in the target
  project, if there is one, unless another choice is made. Nothing is created automatically, and subtasks get none.
- Moving tasks between projects and saving a project as a template do not exist yet.

## Project overview

In plain words: the overview shows two different things side by side. **Status** is what a project manager says about
the project. **Progress** is what can be counted from its tasks. Neither changes the other.

- Status is one of On track, At risk, Off track, On hold or Completed, or not set, with an optional explanation. The
  database allows only project managers to write it and records who and when itself. The activity log notes the change
  without copying the explanation. A duplicated project starts without a status.
- Totals, milestone and sprint progress and estimated hours are worked out by `shared/utils/overview.ts` and
  `milestones.ts` from the tasks already on the board. Archived tasks are left out. A task without an estimate is
  counted as missing one, not as zero hours.
- Tracked hours come from `get_project_time` (finished entries only). The comparison with estimates uses only tasks
  that have one. Running timers are listed separately and are in no total.
- Deadlines come from the board; the two-week workload from `get_workload`; recent GitHub links and activity are small
  reads of their own.
- The status also shows on the Projects and Home lists (`list_projects`).
- There is no calculated health score.

## Workload and capacity

In plain words: the Workload page sets the hours each person has against the work still assigned to them. It is a
planning aid, not a measure of anyone's performance, and there are no scores or rankings.

It is at **Workload** in the sidebar (the whole workspace) and in a project's tabs (that project only). The rules live
in `shared/utils/workload.ts`:

1. Planning looks forward: capacity and remaining work are counted from today to the end of the period.
2. A task's remaining effort is its estimate less all time logged on it, never below zero.
3. That effort is split equally between the assignees, so a shared task is counted once in total.
4. Each share is spread evenly over the person's available days from today (or the start date, if later) to the due
   date. If none of those days is available, it all goes on the due date. Overdue work goes on the first available day
   within a week from today, otherwise on today, so it cannot drift out of sight during leave.
5. Work without a due date cannot be placed on a day and is listed separately.
6. A task without an estimate is never counted as zero hours: it is counted as unestimated and shown as such.

**Capacity.** The workspace default is 40 hours over Monday to Friday. Owners and admins can change it and give one
person other hours or working days. A project manager can set the share of a person's time reserved for that project; it
limits capacity only in the project's own view.

**Availability.** Available hours on a date are none outside the person's working days or on a workspace holiday.
**Leave** and **unavailable** periods can only lower the day; anyone but a viewer can record their own and remove what
they recorded. **Adjusted hours** are set by owners and admins and may raise or lower the day. Where entries overlap,
the lowest result wins. There is deliberately no reason field, no balances and no approval: this is not an HR system.

**Reading it.** A person is over capacity when the planned hours exceed the available hours for the whole period, and
near capacity from 85%. Single days or weeks that are over are named next to the total even when the period as a whole
fits. **Details** lists the reasons and the tasks. Periods longer than 31 days are shown by week; the limit is six
months.

**Data.** `get_workload` returns everything for one page in one request. It runs with the reader's own permissions, so
someone who cannot see a restricted project does not see its tasks or hours in the totals. Filtering by status,
priority or milestone compares only the matching work with the whole capacity. Timing is in
[PERFORMANCE](PERFORMANCE.md#workload-read).

**Live.** While the page is open it keeps one private channel, `workspace:{id}`. Task and time changes, and a broadcast
sent after capacity edits, cause the one read to run again after a short pause. On a project page the project's own
channel covers tasks. Nothing polls.

## Time tracking

In plain words: starting a timer saves one start time; the counting happens on your screen.

- `start_timer` and `stop_timer` use the database's clock. A unique index allows one running timer per person, so two
  tabs or devices cannot both run one.
- The browser measures how far its own clock is from the server's and ticks locally. Nothing is sent while it counts.
- Other tabs of the same browser are told through a `BroadcastChannel`; other devices re-read when their window gets
  focus again. There is no polling.
- A timer stops by itself when its owner is removed from the project or workspace, or deletes the account.

## Development links, templates and followers

- A pasted GitHub address is parsed twice by the same rules: in the browser (`shared/utils/github.ts`) to give quick
  feedback, and in the database, which has the final say.
- A task template is applied by one database function, so the task, its labels, checklist and subtasks are created
  together or not at all. Labels are matched by name in the target project.
- Notices about a task go to its assignees, reporter and followers, each once. Changes within an hour stay one unread
  entry.
- Against a database without these migrations, the new sections stay hidden.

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
- If an account is missing its profile, preferences or workspace, the app calls `ensure_account()` once and loads again.
  If that fails it offers **Try again** and **Sign out**.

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

While a card is being saved, `shared/utils/pendingWrites.ts` keeps the server's state of it apart from the edits still
waiting. The screen shows the first with the second on top, so the echo of an earlier move cannot undo a later one, and
a failed save returns the card to what the server really has, even with no connection.

The drag library moves page elements itself. Every item in a draggable list must therefore be **a plain element
created by the `v-for`**, never a component. Vue then owns exactly the node the library moves. A component may render
several nodes (a context menu's placeholders, or in development just a comment in its template), and a dragged card is
then left behind in its old column. `tests/unit/draggableItems.test.ts` enforces the rule. Background:
[Kanban duplicate cards](knowledge-base/Engineering/Kanban%20Duplicate%20Cards.md).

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
  Edits of your own that are still saving stay on top until the server answers.
- Other task changes refresh only the affected cards, batched so a burst causes one request.
- Deletions and join-table changes cannot be filtered per project by Postgres Changes, so the writer also sends a
  "refresh" broadcast. A broadcast carries at most the IDs of changed tasks, never their content.
- Presence lists who has the project open.
- After a dropped connection the board refetches. The channel is removed when you leave the project. There is no
  polling.

## Editing text safely

Titles and descriptions carry a `content_version`. A save only succeeds if the version you started from is still
current, so one person cannot silently overwrite another. The panel also warns before discarding unsaved text.

## Server routes

| Route                          | Who may call it                  | Purpose                                                      |
| ------------------------------ | -------------------------------- | ------------------------------------------------------------ |
| `GET /api/capabilities`        | Anyone                           | Says whether email and account deletion are set up           |
| `POST /api/invitations`        | Signed in, same origin           | Creates an invitation as the caller, emails it if configured |
| `POST /api/attachments/verify` | The uploader, same origin        | Reads a new file and releases or removes it                  |
| `POST /api/account/delete`     | Signed in, same origin           | Deletes the caller's account                                 |
| `GET /api/cron/maintenance`    | Scheduler with the shared secret | Deadline notices, waiting files, file cleanup, email digests |

## Security headers

Fixed headers are set in `nuxt.config.ts`. In production, `server/plugins/security-headers.ts` also gives each page a
Content Security Policy with a fresh nonce for its scripts.

## Errors

`app/utils/errors.ts` turns failures into readable sentences; raw database text is not shown. Failed writes surface as a
toast from one central place, and optimistic changes roll back.
