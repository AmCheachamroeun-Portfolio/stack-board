# Notifications

An inbox for assignments, mentions, comments, status changes, deadlines, sprint changes and invitations. Each person
chooses which kinds they receive. Deadline notices come from a daily job. An email digest is optional and needs
Resend with a verified domain; delivery has not been verified.

**Following:** anyone who can open a task, viewers included, can follow it. Creators follow their new tasks by default.
Assignees, the reporter and followers hear about comments, moves, and changes to due date, priority or archiving, each
person once. Both behaviours can be switched off.

Code: `app/features/tasks/followers.ts`, `app/features/notifications`, `app/pages/inbox.vue`, `shared/utils/notifications.ts`, `server/utils`.

Related: [[Features/Collaboration|Collaboration]] · [[Engineering/Deployment|Deployment]]
