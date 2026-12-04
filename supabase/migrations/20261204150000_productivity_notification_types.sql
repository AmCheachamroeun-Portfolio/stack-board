-- Notification kinds for reminders, approvals and automation rules.
-- On their own because Postgres cannot use a new enum value in the transaction that adds it.
alter type public.notification_type add value if not exists 'task_reminder';
alter type public.notification_type add value if not exists 'approval_requested';
alter type public.notification_type add value if not exists 'approval_decided';
alter type public.notification_type add value if not exists 'automation';
