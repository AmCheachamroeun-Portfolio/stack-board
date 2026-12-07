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

  workspaceAudit:
    family<[workspaceId: string, event: string, actor: string, from: string, through: string]>('workspace-audit'),
  members: family<[workspaceId: unknown]>('members'),
  invitations: family<[workspaceId: unknown]>('invitations'),
  invitation: family<[token: unknown]>('invite'),
  myInvitations: family<[]>('my-invitations'),

  portfolio: family<[workspace: unknown]>('portfolio'),
  projects: family<[workspaceId: unknown]>('projects'),
  board: family<[projectId: unknown]>('board'),
  task: family<[taskId: unknown]>('task'),
  sprintRetrospective: family<[sprintId: unknown]>('sprint-retrospective'),
  retrospectiveActions: family<[sprintId: unknown]>('retrospective-actions'),
  relationshipSearch:
    family<[task: string, phrase: string, sameProject: boolean, hasChecklist: boolean]>('relationship-search'),
  projectGoals: family<[projectId: string]>('project-goals'),
  projectMute: family<[user: unknown, projectId: unknown]>('project-mute'),
  projectFiles: family<[projectId: unknown]>('project-files'),
  checklistTemplates: family<[projectId: unknown]>('checklist-templates'),
  taskBookmark: family<[user: unknown, task: unknown]>('task-bookmark'),
  taskRecurrence: family<[taskId: unknown]>('task-recurrence'),
  taskRelationships: family<[taskId: unknown]>('task-relationships'),
  descriptionHistory: family<[projectId: unknown, taskId: unknown]>('task-description-history'),
  dependencies: family<[projectId: unknown]>('dependencies'),
  destinationColumns: family<[projectId: unknown]>('destination-columns'),
  movePreview: family<[request: unknown]>('move-preview'),
  views: family<[projectId: unknown]>('views'),
  archived: family<[projectId: unknown]>('archived'),
  templates: family<[workspaceId: unknown]>('task-templates'),
  activity: family<[projectId: unknown]>('project-activity'),
  developmentLinks: family<[projectId: unknown]>('development-links'),
  fields: family<[projectId: unknown]>('custom-fields'),
  approvals: {
    all: ['approvals'] as const,
    task: (taskId: unknown) => ['approvals', 'task', taskId] as const,
    project: (projectId: unknown) => ['approvals', 'project', projectId] as const,
    mineAll: ['approvals', 'mine'] as const,
    mine: (workspaceId: unknown) => ['approvals', 'mine', workspaceId] as const,
  },
  automation: family<[projectId: unknown]>('automation'),
  automationRuns: family<[ruleId: unknown]>('automation-runs'),
  reminders: {
    all: ['reminders'] as const,
    task: (taskId: unknown) => ['reminders', 'task', taskId] as const,
    mine: (workspaceId: unknown) => ['reminders', 'mine', workspaceId] as const,
  },
  recentTasks: family<[workspaceId: unknown]>('recent-tasks'),
  timeline: family<[workspaceId: unknown, query: unknown]>('workspace-timeline'),
  weeklySummary: family<[workspaceId: unknown, from: unknown]>('weekly-summary'),
  taskRequestForm: family<[projectId: unknown]>('project-task-form'),
  projectNotes: {
    ...family<[projectId: unknown, term: unknown, category: unknown, archived: unknown, page: unknown]>(
      'project-notes',
    ),
    project: (projectId: unknown) => ['project-notes', projectId] as const,
  },
  noteHistory: family<[noteId: unknown]>('note-history'),
  projectNote: family<[projectId: unknown, noteId: unknown]>('project-note'),
  projectTemplates: family<[workspaceId: unknown]>('project-templates'),
  workload: family<[workspaceId: unknown, from: unknown, to: unknown, projectId: unknown]>('workload'),
  analytics: family<[projectId: unknown]>('analytics'),
  burndown: family<[projectId: unknown, sprintId: unknown]>('burndown'),

  home: {
    ...family<[workspaceId: unknown]>('home'),
    /** Nested under home, so refreshing home refreshes it too. */
    personal: (collection: unknown) => ['home', 'personal', collection] as const,
  },
  searchHistory: family<[userId: unknown, workspace: unknown]>('search-history'),
  search: family<[workspaceId: unknown, term: unknown]>('search'),

  /** Every time figure sits under one prefix: starting, stopping or editing changes several at once. */
  time: {
    all: ['time'] as const,
    active: (userId: unknown) => ['time', 'active', userId] as const,
    task: (taskId: unknown) => ['time', 'task', taskId] as const,
    mine: (workspaceId: unknown, from: unknown, to: unknown) => ['time', 'mine', workspaceId, from, to] as const,
    minePage: (workspaceId: unknown, from: unknown, to: unknown, projectId: unknown, cursor: unknown) =>
      ['time', 'mine-page', workspaceId, from, to, projectId, cursor] as const,
    project: (projectId: unknown, from: unknown) => ['time', 'project', projectId, from] as const,
    running: (projectId: unknown) => ['time', 'running', projectId] as const,
  },

  notifications: family<[filter: unknown]>('notifications'),
  unread: family<[]>('unread'),
}

/** Marks writes to one board, so refetching can wait until the last of them has finished. */
export const writeKey = (projectId: string) => ['task-write', projectId] as const

/** Cached reports affected by task, sprint or project writes. */
export const projectReportKeys = (projectId: string) =>
  [queryKeys.analytics.of(projectId), queryKeys.activity.of(projectId), [...queryKeys.burndown.all, projectId]] as const
