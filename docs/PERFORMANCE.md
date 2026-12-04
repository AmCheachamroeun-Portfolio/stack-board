# Performance

In plain words: the app felt slow mainly because the database repeated the same permission check for every row, the
browser downloaded code before it was needed, and every small edit reloaded the whole board. All three are changed.

**All figures below were measured on a local test machine, not on your hosted project.** The database changes only
take effect in production after the new migrations are applied ([MANUAL_TASKS.md](MANUAL_TASKS.md)).

## Database

PostgreSQL 16, one project with 500 tasks, median of 7 runs, before and after
`20261203120000_read_performance.sql`.

| Function               | Before (ms) | After (ms) |
| ---------------------- | ----------: | ---------: |
| `get_board`            |     512–539 |         18 |
| `list_projects`        |     113–145 |        1.2 |
| `get_my_tasks`         |     148–196 |        2.4 |
| `get_home`             |     150–208 |        3.2 |
| `get_analytics`        |     179–189 |         43 |
| `search_workspace`     |     119–155 |        3.8 |
| Unread notifications   |          73 |        0.4 |
| Notification list page |         4.8 |        0.2 |

`get_context` takes about 0.6 ms and `get_task` 3–5 ms.

- **Cause:** every read policy called a `security definer` function once per row. Postgres cannot inline those.
- **Fix:** each policy now builds the set of visible IDs once per statement and tests membership against it.
- **Same answers:** 279 result snapshots taken as different users were identical before and after, and the permission
  tests pass.
- **Indexes:** three were added on `project_id` (checklist items, comments, attachments). With 154,000 comments,
  `get_board` went from 30.9 ms to 9.8 ms. No other index was added without a measurement.

## Reads after the 4 December migrations

Two read functions gained new data: `get_board` (the project's repositories) and `get_task` (development links and
followers). Same local test data as above (500 tasks), median of 7 runs, two rounds, before and after all five
migrations.

| Function       | Before (ms) | After (ms) |
| -------------- | ----------: | ---------: |
| `get_board`    |   17.8–18.2 |  17.4–17.7 |
| `get_task`     |     2.5–2.6 |    3.1–3.6 |
| `get_my_tasks` |     2.5–2.6 |    2.5–2.7 |
| `get_home`     |         3.5 |    3.4–3.8 |

Opening a task costs about 0.5–1 ms more in the database. The measured task had followers but no development links.
The time report functions were not measured. A running timer writes nothing and polls nothing.

## Workload read

`get_workload` for a whole workspace, two weeks, synthetic data (5 projects, 20 people, 5 time entries a task, half
the tasks finished at various ages). Local PostgreSQL 16, as a signed-in owner, median of 7 runs. One request per page
view; none per person.

| Tasks | Before (ms) | After (ms) | Response size |
| ----: | ----------: | ---------: | ------------: |
|   100 |         6.7 |        8.8 |         23 kB |
|   500 |        11.0 |        9.6 |         97 kB |
| 1,000 |        20.2 |       15.2 |        194 kB |
| 2,000 |        32.6 |       25.2 |        385 kB |

"After" returns more (holidays, entry kinds, all milestones) and sums time only for the tasks returned. At 100 tasks the
difference is a couple of milliseconds. Response size is uncompressed and grows with open tasks. Network time and the
browser's own work were not measured.

## What the browser downloads

Production build, cold cache, JavaScript in kB (raw / gzip). "Needed" is what the screen waits for; "total" includes
background prefetching.

| Screen                 | Needed before    | Needed after  | Total before   | Total after    |
| ---------------------- | ---------------- | ------------- | -------------- | -------------- |
| Sign-in                | 747.3 / 235.6    | 743.8 / 233.8 | 878.7 / 281.9  | 854.1 / 271.9  |
| Home                   | 838.2 / 278.9    | 684.3 / 221.5 | 1041.4 / 343.4 | 786.7 / 255.3  |
| Board                  | 1333.1 / 428.6   | 934.2 / 303.3 | 1781.0 / 573.4 | 1005.9 / 331.1 |
| After a task is opened | (already loaded) | on demand     | 1781.0 / 573.4 | 1417.1 / 461.3 |

CSS went from 58.6 / 12.9 to 59.3 / 13.1. The number of API requests per screen did not change (sign-in 1, home 5,
board 6, opening a task 1).

- Links to the calendar and table views no longer download those libraries just by being visible.
- The text editor is no longer prefetched in the background. It downloads the first time you open a task.
- The command palette, dialogs and task panel load when first used.

## The large start-up file (3 December)

The build warned that one file was over 500 kB. Everything the app needs at start-up was in it, a third being the
Supabase client. The client now has its own file. Nuxt's own rule (all other start-up code in one file) is restated in
`nuxt.config.ts`, because setting any rule replaces it.

| Production build, JavaScript   | Before              | After               |
| ------------------------------ | ------------------- | ------------------- |
| Largest start-up file (raw/gz) | 659.9 / 207.5 kB    | 424.9 / 146.5 kB    |
| Supabase file                  | (inside the above)  | 233.9 / 60.8 kB     |
| Largest file of any kind       | 659.9 kB            | 424.9 kB            |
| Files / total raw size         | 102 / 2018.4 kB     | 104 / 2018.3 kB     |
| Sign-in, cold (files, raw, gz) | 31, 835.5, 266.0 kB | 33, 835.3, 266.2 kB |
| Board, cold (files, raw, gz)   | 63, 983.3, 323.5 kB | 65, 983.2, 323.8 kB |

- **A first visit downloads the same amount.** This is not a speed-up for new visitors.
- **Returning visitors benefit:** after a change to app code, 103 of 104 files kept their names, including the Supabase
  file, so only the 425 kB file (146 kB compressed) is downloaded again instead of 660 kB (208 kB).
- The other large files (text editor 411 kB, calendar 239 kB, charts 168 kB) were already loaded only when used.
- Two other splitting settings were measured and rejected: they removed the warning but made a cold sign-in download
  56 files and 278.7 kB compressed.
- The warning limit was not raised.

The timeline added later the same day is downloaded only when opened: one file of 14.4 kB (5.9 kB compressed). With it,
a first visit to the board downloads 984.0 kB (324.1 kB compressed) in 65 files. It reuses the loaded board and adds one
request for dependency pairs.

## Load time

Milliseconds, median of 7, **LCP / content visible**. LCP ("largest contentful paint") is roughly when the main thing
on screen appears. The slower profile simulates a 100 ms round trip, 10 Mbit/s and a four times slower processor, with
gzip. Both versions ran against the same local database.

| Screen  | Local before | Local after | Slower profile before | Slower profile after |
| ------- | ------------ | ----------- | --------------------- | -------------------- |
| Sign-in | 212 / 244    | 212 / 245   | 848 / 924             | 904 / 1000           |
| Home    | 348 / 420    | 348 / 432   | 1712 / 2107           | 1556 / 1603          |
| Board   | 476 / 526    | 480 / 493   | 2252 / 2309           | 2048 / 2181          |

All screens are under the 2.5 s LCP target in this test. Home and board improved on the slower profile. Sign-in did
not: its medians were about 60–75 ms higher after, in two separate rounds, although the request sequence is nearly
identical (single traces: 955 ms before, 967 ms after). Treat sign-in as unchanged to slightly slower.

## Saving a change

500-task board, data downloaded to refresh after one edit (raw / gzip kB).

| Edit            | Before       | After      |
| --------------- | ------------ | ---------- |
| Change priority | 384.7 / 21.7 | 3.0 / 1.2  |
| Move to column  | 385.4 / 21.9 | 10.2 / 4.1 |

The new `get_task_cards` function returns only the affected cards. Until its migration is applied, the app notices it
is missing (one `404`, once) and reloads the whole board as before. Deletes, bulk edits, column changes and
reconnections still reload the board on purpose.

Your own change to assignees, labels, checklists or dependencies is also echoed back by live updates, which causes a
second small request.

## Cloud request times

You saw requests of about 1.1–1.3 seconds. This was not reproduced, because the hosted project could not be reached
from the test workspace. The database changes remove a large server-side cost that grows with data, but network
distance and the free plan's small server may also matter. After applying the migrations, measure again:

1. Open the app, then your browser's developer tools → **Network**, and reload a board.
2. Compare the waiting time of `rpc/get_board` with `auth/v1/settings`, which barely touches the database. A large
   `settings` time points at the network or a cold project; a large gap between the two points at the query.
3. In Supabase, open **Reports → Query Performance** and look at mean times for the `get_*` functions.

## Limits

The build on this round: client 2.41 MB (834 kB gzip), server 4.19 MB; before it 2.37 MB (822 kB) and 4.18 MB.

- A board loads all unarchived tasks of a project. This suits hundreds to a few thousand tasks.
- `get_analytics` is the slowest function measured (43 ms at 500 tasks).
- The download table under "What the browser downloads" predates the start-up file split above.
- No load test with many simultaneous users was run.
