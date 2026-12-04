-- A notification kind for changes to followed or assigned tasks.
-- On its own because Postgres cannot use a new enum value in the transaction that adds it.
alter type public.notification_type add value if not exists 'task_updated';
