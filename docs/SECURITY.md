# Security

The short version: the browser is never trusted. Even someone who skips the interface and calls the database directly
can only see and change what their role allows.

## Roles

| Action                                                  | Owner |          Admin           |      Member       |   Viewer   |
| ------------------------------------------------------- | :---: | :----------------------: | :---------------: | :--------: |
| Read visible projects                                   |   ✓   |            ✓             |         ✓         |     ✓      |
| Create and edit tasks, comments, files, sprints, labels |   ✓   |            ✓             |         ✓         |            |
| Create projects                                         |   ✓   |            ✓             |         ✓         |            |
| Project settings, columns, access, deletion             |   ✓   |            ✓             | own projects only |            |
| See restricted projects                                 |   ✓   |            ✓             |     if added      |  if added  |
| Invite people, change roles, remove people              |   ✓   | Members and Viewers only |    leave only     | leave only |
| Workspace settings                                      |   ✓   |            ✓             |                   |            |
| Transfer, archive or delete the workspace               |   ✓   |                          |                   |            |

Also: a task can be deleted by its creator or a project manager; comments are edited only by their author and removed
by the author or a project manager; files are removed by the uploader or a project manager. Nobody can change their own
role. Task work in archived projects and workspaces is read-only.

### Newer tables

| Data                                 | Who can read it                | Who can change it                                              |
| ------------------------------------ | ------------------------------ | -------------------------------------------------------------- |
| Development links                    | Anyone who can see the project | Editors of the project                                         |
| Project repositories                 | Anyone who can see the project | Project managers                                               |
| Time entries, including their notes  | Anyone who can see the project | Only the author edits; the author or a project manager deletes |
| Project task templates               | Anyone who can see the project | Editors of the project                                         |
| Workspace task templates             | Workspace members              | Owners and admins                                              |
| Follows                              | Anyone who can see the project | Only yourself; viewers may follow                              |
| Milestones                           | Anyone who can see the project | Editors of the project                                         |
| Project status and explanation       | Anyone who can see the project | Project managers                                               |
| Weekly hours and different-hour days | Workspace members              | Owners and admins                                              |
| A person's share for a project       | Anyone who can see the project | Project managers                                               |

- Only `github.com` addresses are accepted. The database rebuilds the address and reads its kind and repository itself;
  links open in a new tab without access to the page they came from. Nothing is fetched from GitHub.
- Timers start and stop only through functions that use the server's clock. A timer stops when its owner loses access.
- Using a template from somewhere it is not offered gives the same refusal as one that does not exist.
- Notices go only to people who can still see the project.
- Workload totals are gathered with the reader's own permissions, so hidden projects are not counted. Days with
  different hours store dates and a number only, with no reason.

## Layers

1. **Grants.** All privileges are revoked, then granted table by table and, for updates and inserts, column by column.
   A request cannot set fields such as owner, workspace, task number, position or completion time.
2. **Row level security** on every table in the `public` schema.
3. **Functions** that need elevated rights (`security definer`) set an empty `search_path`, confirm there is a signed-in
   caller, and check that caller's role. Read functions are `security invoker`.
4. **Constraints and triggers** keep data consistent whoever writes it.

Never disable row level security to fix a bug. Fix the policy and add a test.

## Risks and responses

| Risk                                      | Response                                                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Reading another workspace (IDOR, leakage) | Policies derive access from the signed-in user, not from IDs sent by the client                                                       |
| Privilege escalation                      | Roles change only through checked functions; the owner role only through transfer                                                     |
| Mass assignment                           | Column-level grants                                                                                                                   |
| SQL injection                             | Parameterised queries and typed function arguments; search wildcards are escaped                                                      |
| Cross-site scripting                      | Rich text stored as JSON and rendered by the editor; unsafe link protocols rejected; email HTML escaped                               |
| Cross-site request forgery                | Server routes that change data require a matching `Origin` header; cookies are `SameSite=Lax`                                         |
| Open redirect                             | Post-sign-in destinations are limited to in-app paths                                                                                 |
| Clickjacking and sniffing                 | `X-Frame-Options`, `frame-ancestors 'none'`, `nosniff`, referrer and permissions policies                                             |
| Injected scripts                          | Production pages allow only the app's own scripts and a per-request nonce; connections only to the app and Supabase                   |
| Deleting someone else's picture           | Avatar and logo paths must sit in the owner's folder, and cleanup removes only such paths                                             |
| Spreadsheet formula injection             | Exported CSV cells that look like formulas are neutralised                                                                            |
| Invitation misuse                         | Only a hash of the token is stored; tied to the invited, confirmed address; single use; expires in 7 days; revocable                  |
| Losing workspace ownership                | One-owner index, deferred trigger, owner cannot be removed or demoted                                                                 |
| Upload abuse                              | Private bucket, size and type limits, strict paths, and a server check before others can read a file                                  |
| Unauthorized live updates                 | Private channels authorised by policies; change events filtered by RLS                                                                |
| Request abuse                             | Per-instance limits on server routes; database caps (50 invitations per workspace per day, 20 owned workspaces); Supabase Auth limits |
| Information exposure                      | Friendly error messages; logs contain no passwords, tokens or message contents                                                        |

## Files

Attachments are private. The app asks for a signed link that lasts 60 seconds when you open or download one. Avatars and
workspace logos are in a separate public bucket limited to PNG, JPEG and WebP up to 2 MB: anyone with the exact link can
view them, so do not use sensitive images there.

New attachments go through these controls (migration `20261204143000_attachment_verification`):

1. **Upload:** the bucket limits size and type; the path must be workspace, project, task and a file name, in a project
   the person can edit, and must not already belong to a record.
2. **Waiting:** a new record is `pending`. Only the uploader can read the file.
3. **Check:** the server downloads it with the secret key and compares extension, declared type, stored type, size and
   first bytes (text must be valid UTF-8 without control bytes). A mismatch removes record and file. Only the server
   can mark a file `passed`.
4. **Reading:** files with a record follow that record's permissions; files without one are readable only by their
   owner or a project manager. Guessing a path gets nothing.
5. **Showing:** only checked images and PDFs are previewed. HTML, SVG and script are not accepted types.

The browser runs the same checks first, but only to give a quick message. Uploads that never got a record are removed by
the daily job after a day. Files uploaded before this change are marked `legacy`: usable as before, never checked.

These checks stop mislabelled files. They **do not** show that a file is free of malware.

When rows that own files are deleted, the files are queued and removed by the maintenance job.

## Secrets

- `NUXT_SUPABASE_SECRET_KEY`, `NUXT_CRON_SECRET` and `NUXT_RESEND_API_KEY` are server-only. Never give them a
  `NUXT_PUBLIC_` prefix.
- The publishable (anon) key is meant to be public.
- `.env` files are ignored by git. If a secret is ever committed, rotate it; deleting the commit is not enough.

## Account deletion

The server confirms the session with the Auth server, requires you to type your email address, and refuses while you own
a workspace that has other members. Solo workspaces are removed. Contributions to shared workspaces remain, no longer
linked to your name.

## Dependencies

`pnpm audit` on 4 December 2026: no known vulnerabilities; no dependency was added. On 3 December 2026 `pnpm audit` listed 21 advisories (18 high, 3 moderate, none critical), all in `tar` and `minimatch`
inside the build tooling; neither package is in the built server. Two overrides in `package.json`, each limited to the
package that pulls the old version in, cleared them (`pnpm audit`: no known vulnerabilities):

| Override                   | Version change   | Pulled in by              |
| -------------------------- | ---------------- | ------------------------- |
| `@mapbox/node-pre-gyp>tar` | 7.5.24 → 8.1.0   | Nitro's file tracing      |
| `readdir-glob>minimatch`   | 10.2.6 → 11.0.10 | Nitro's archive packaging |

Both force a newer **major** version than the parent asks for. Checked: unpacking and pattern matching through those
paths, a normal build and a Vercel-preset build. Remove each override once the parent package moves on. If a future
build fails inside either package, remove its override first.

Not upgraded, because each is a major version that needs its own testing: FullCalendar 7, TanStack Table 9,
TypeScript 7, Vitest 5.

## Not covered yet

- No multi-factor sign-in in the interface.
- Uploaded files are not scanned for malware. The server checks type and first bytes only.
- Styles are still allowed inline by the Content Security Policy.
- Server-route rate limits do not coordinate across serverless instances.
- No external penetration test. The database tests cover the permission rules listed in [TESTING.md](TESTING.md).
- Dashboard settings of the hosted services were not reviewed; see [MANUAL_TASKS.md](MANUAL_TASKS.md).

## Reporting a problem

Report privately to the repository owner (for example with a GitHub private security advisory), not in a public issue.
