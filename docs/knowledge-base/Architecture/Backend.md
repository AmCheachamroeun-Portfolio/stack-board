# Backend

Two layers: PostgreSQL functions called from the browser, and a few Nitro routes for secret-bearing jobs.

| Route                       | Job                                       |
| --------------------------- | ----------------------------------------- |
| `GET /api/capabilities`     | Which optional features are configured    |
| `POST /api/invitations`     | Create and optionally email an invitation |
| `POST /api/account/delete`  | Delete the caller's account               |
| `GET /api/cron/maintenance` | Deadlines, file cleanup, email digests    |

`server/plugins/security-headers.ts` adds the Content Security Policy in production.

Related: [[Architecture/Database Architecture|Database Architecture]] · [[Engineering/Security|Security]] ·
[Server routes](../../ARCHITECTURE.md#server-routes)
