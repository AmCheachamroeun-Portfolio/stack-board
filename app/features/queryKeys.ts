/**
 * Every TanStack Query cache key, in one place. Each family has `all`, the prefix that refreshes the
 * whole family, so a key and the invalidation that targets it cannot drift apart.
 *
 * Values may be refs: Vue Query unwraps them, and a new key is fetched when one changes.
 */
const family = <A extends unknown[]>(name: string) => ({
  all: [name] as const,
  of: (...args: A) => [name, ...args] as const,
})

export const queryKeys = {
  /** The signed-in user, their preferences and workspaces. */
  context: family<[userId: unknown]>('context'),
  capabilities: family<[]>('capabilities'),
  authProviders: family<[]>('auth-providers'),

  members: family<[workspaceId: unknown]>('members'),
  invitations: family<[workspaceId: unknown]>('invitations'),
  invitation: family<[token: unknown]>('invite'),
  myInvitations: family<[]>('my-invitations'),

  projects: family<[workspaceId: unknown]>('projects'),
  board: family<[projectId: unknown]>('board'),
  task: family<[taskId: unknown]>('task'),
  dependencies: family<[projectId: unknown]>('dependencies'),
  views: family<[projectId: unknown]>('views'),
  archived: family<[projectId: unknown]>('archived'),
  templates: family<[workspaceId: unknown]>('task-templates'),
  activity: family<[projectId: unknown, stamp: unknown]>('project-activity'),
  developmentLinks: family<[projectId: unknown]>('development-links'),
  workload: family<[workspaceId: unknown, from: unknown, to: unknown, projectId: unknown]>('workload'),
  analytics: family<[projectId: unknown, stamp: unknown]>('analytics'),
  burndown: family<[sprintId: unknown, stamp: unknown]>('burndown'),

  home: {
    ...family<[workspaceId: unknown]>('home'),
    /** Nested under home, so refreshing home refreshes it too. */
    mine: (workspaceId: unknown) => ['home', 'mine', workspaceId] as const,
  },
  search: family<[workspaceId: unknown, term: unknown]>('search'),

  /** Every time figure sits under one prefix: starting, stopping or editing changes several at once. */
  time: {
    all: ['time'] as const,
    active: (userId: unknown) => ['time', 'active', userId] as const,
    task: (taskId: unknown) => ['time', 'task', taskId] as const,
    mine: (workspaceId: unknown, from: unknown, to: unknown) => ['time', 'mine', workspaceId, from, to] as const,
    project: (projectId: unknown, from: unknown) => ['time', 'project', projectId, from] as const,
    running: (projectId: unknown) => ['time', 'running', projectId] as const,
  },

  notifications: family<[filter: unknown]>('notifications'),
  unread: family<[]>('unread'),
}

/** Marks writes to one board, so refetching can wait until the last of them has finished. */
export const writeKey = (projectId: string) => ['task-write', projectId] as const
