-- StackBoard core schema.
create extension if not exists pg_trgm with schema extensions;

-- Helpers that must never be reachable through the Data API live here.
create schema if not exists private;

create type public.workspace_role as enum ('owner', 'admin', 'member', 'viewer');
create type public.project_visibility as enum ('workspace', 'restricted');
create type public.task_priority as enum ('none', 'low', 'medium', 'high', 'urgent');
create type public.task_type as enum ('task', 'bug', 'story', 'feature', 'epic', 'improvement');
create type public.column_category as enum ('backlog', 'unstarted', 'started', 'completed');
create type public.sprint_status as enum ('planned', 'active', 'completed');
create type public.notification_type as enum (
  'task_assigned', 'task_mentioned', 'comment_added', 'status_changed',
  'workspace_invitation', 'deadline_upcoming', 'task_overdue', 'sprint_update'
);

-- Rich text is stored as editor JSON, never HTML. Only safe link protocols are accepted.
create function private.doc_is_safe(doc jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select doc is null or (
    octet_length(doc::text) <= 200000
    and not exists (
      select 1 from jsonb_path_query(doc, 'strict $.**.href') as h
      where jsonb_typeof(h) = 'string' and (h #>> '{}') !~* '^(https?://|mailto:|/[^/]|#)'
    )
  );
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '' check (char_length(full_name) <= 80),
  avatar_path text check (char_length(avatar_path) <= 300),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  slug text not null unique,
  icon text not null default 'layers' check (char_length(icon) <= 32),
  color text not null default 'viridian' check (char_length(color) <= 24),
  logo_path text check (char_length(logo_path) <= 300),
  is_personal boolean not null default false,
  default_project_visibility public.project_visibility not null default 'workspace',
  created_by uuid references public.profiles (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.workspace_role not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create unique index workspace_members_one_owner on public.workspace_members (workspace_id) where role = 'owner';
create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  role public.workspace_role not null default 'member' check (role <> 'owner'),
  token_hash text not null unique,
  invited_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  declined_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index workspace_invitations_pending on public.workspace_invitations (workspace_id, email)
  where accepted_at is null and declined_at is null and revoked_at is null;
create index workspace_invitations_email_idx on public.workspace_invitations (email);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  key text not null check (key ~ '^[A-Z][A-Z0-9]{1,7}$'),
  description text not null default '' check (char_length(description) <= 2000),
  icon text not null default 'layers' check (char_length(icon) <= 32),
  color text not null default 'viridian' check (char_length(color) <= 24),
  visibility public.project_visibility not null default 'workspace',
  owner_id uuid references public.profiles (id) on delete set null,
  start_date date,
  due_date date,
  sprints_enabled boolean not null default false,
  task_counter integer not null default 0,
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, key),
  unique (id, workspace_id),
  check (due_date is null or start_date is null or due_date >= start_date)
);

create table public.project_members (
  project_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.workspace_members (workspace_id, user_id) on delete cascade
);
create index project_members_user_idx on public.project_members (user_id);

create table public.project_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create table public.project_visits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  visited_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create table public.board_columns (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null default 'slate' check (char_length(color) <= 24),
  category public.column_category not null default 'unstarted',
  position double precision not null,
  wip_limit integer check (wip_limit between 1 and 999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id)
);
create index board_columns_project_idx on public.board_columns (project_id, position);

create table public.sprints (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  goal text not null default '' check (char_length(goal) <= 500),
  start_date date,
  end_date date,
  status public.sprint_status not null default 'planned',
  started_at timestamptz,
  completed_at timestamptz,
  completed_points integer,
  committed_points integer,
  completed_count integer,
  committed_count integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create unique index sprints_one_active on public.sprints (project_id) where status = 'active';
create index sprints_project_idx on public.sprints (project_id, status);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  number integer not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description jsonb check (private.doc_is_safe(description)),
  description_text text not null default '' check (char_length(description_text) <= 50000),
  column_id uuid not null,
  position double precision not null,
  priority public.task_priority not null default 'none',
  type public.task_type not null default 'task',
  reporter_id uuid references public.profiles (id) on delete set null,
  start_date date,
  due_date date,
  estimate_hours numeric(7, 2) check (estimate_hours >= 0),
  story_points integer check (story_points between 0 and 100),
  sprint_id uuid,
  parent_task_id uuid,
  completed_at timestamptz,
  archived_at timestamptz,
  content_version integer not null default 1,
  version integer not null default 1,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', description_text), 'B')
  ) stored,
  unique (project_id, number),
  unique (id, project_id),
  foreign key (column_id, project_id) references public.board_columns (id, project_id),
  foreign key (sprint_id, project_id) references public.sprints (id, project_id) on delete set null (sprint_id),
  foreign key (parent_task_id, project_id) references public.tasks (id, project_id) on delete set null (parent_task_id),
  check (parent_task_id is distinct from id),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create index tasks_board_idx on public.tasks (project_id, column_id, position) where archived_at is null;
create index tasks_due_idx on public.tasks (due_date) where archived_at is null and completed_at is null;
create index tasks_sprint_idx on public.tasks (sprint_id) where sprint_id is not null;
create index tasks_parent_idx on public.tasks (parent_task_id) where parent_task_id is not null;
create index tasks_completed_idx on public.tasks (project_id, completed_at) where completed_at is not null;
create index tasks_search_idx on public.tasks using gin (search);
create index tasks_title_trgm_idx on public.tasks using gin (title extensions.gin_trgm_ops);

create table public.task_assignees (
  task_id uuid not null,
  project_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, user_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index task_assignees_user_idx on public.task_assignees (user_id);
create index task_assignees_project_idx on public.task_assignees (project_id);

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 32),
  color text not null default 'slate' check (char_length(color) <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id)
);
create unique index labels_name_idx on public.labels (project_id, lower(name));

create table public.task_labels (
  task_id uuid not null,
  label_id uuid not null,
  project_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (task_id, label_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (label_id, project_id) references public.labels (id, project_id) on delete cascade
);
create index task_labels_project_idx on public.task_labels (project_id);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  content text not null check (char_length(btrim(content)) between 1 and 300),
  is_done boolean not null default false,
  position double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index checklist_items_task_idx on public.checklist_items (task_id, position);

create table public.task_dependencies (
  blocking_task_id uuid not null,
  blocked_task_id uuid not null,
  project_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (blocking_task_id, blocked_task_id),
  foreign key (blocking_task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (blocked_task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  check (blocking_task_id <> blocked_task_id)
);
create index task_dependencies_blocked_idx on public.task_dependencies (blocked_task_id);
create index task_dependencies_project_idx on public.task_dependencies (project_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  parent_id uuid,
  body jsonb not null check (private.doc_is_safe(body)),
  body_text text not null check (char_length(btrim(body_text)) between 1 and 10000),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, task_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (parent_id, task_id) references public.comments (id, task_id) on delete cascade
);
create index comments_task_idx on public.comments (task_id, created_at);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  uploader_id uuid default auth.uid() references public.profiles (id) on delete set null,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime_type text not null check (char_length(mime_type) <= 120),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index attachments_task_idx on public.attachments (task_id);

-- Storage objects cannot be removed from SQL, so deletions are queued for the maintenance job.
create table public.storage_deletion_queue (
  id bigint generated always as identity primary key,
  bucket text not null,
  path text not null,
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_workspace_idx on public.activity_logs (workspace_id, created_at desc);
create index activity_project_idx on public.activity_logs (project_id, created_at desc);
create index activity_task_idx on public.activity_logs (task_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  type public.notification_type not null,
  data jsonb not null default '{}',
  dedupe_key text,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_task_idx on public.notifications (task_id);

create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  task_assigned boolean not null default true,
  task_mentioned boolean not null default true,
  comment_added boolean not null default true,
  status_changed boolean not null default true,
  deadlines boolean not null default true,
  sprint_updates boolean not null default true,
  email_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  density text not null default 'comfortable' check (density in ('comfortable', 'compact')),
  default_view text not null default 'board' check (default_view in ('board', 'list', 'table', 'calendar')),
  date_format text not null default 'medium' check (date_format in ('medium', 'dmy', 'mdy', 'iso')),
  time_format text not null default '24h' check (time_format in ('12h', '24h')),
  last_workspace_id uuid references public.workspaces (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Signed point deltas per sprint, recorded as tasks change. Burndown charts read only this history.
create table public.sprint_events (
  id bigint generated always as identity primary key,
  sprint_id uuid not null references public.sprints (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  scope_points integer not null,
  done_points integer not null,
  scope_count integer not null,
  done_count integer not null,
  created_at timestamptz not null default now()
);
create index sprint_events_idx on public.sprint_events (sprint_id, created_at);
