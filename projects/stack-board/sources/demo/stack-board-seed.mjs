import { createClient } from '@supabase/supabase-js'

const { NUXT_PUBLIC_SUPABASE_URL, NUXT_PUBLIC_SUPABASE_KEY, STACKBOARD_DEMO_PASSWORD } = process.env
const target = new URL(NUXT_PUBLIC_SUPABASE_URL)
if (
  !['http://127.0.0.1:55321', 'http://127.0.0.1:56321'].includes(target.origin) ||
  !NUXT_PUBLIC_SUPABASE_KEY ||
  !STACKBOARD_DEMO_PASSWORD
) {
  throw new Error(
    'Use the disposable Studio North stack on loopback port 55321 or 56321 and the existing local seed password.',
  )
}
const date = (offset) => {
  const value = new Date()
  value.setDate(value.getDate() + offset)
  return value.toISOString().slice(0, 10)
}
const doc = (text) => ({
  type: 'doc',
  content: text.split('\n').map((line) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: line }],
  })),
})
const read = async (operation, context) => {
  const { data, error } = await operation
  if (error) throw new Error(`${context}: ${error.message}`)
  return data
}
const signIn = async (name) => {
  const email = `${name}@example.com`
  const db = createClient(target.origin, NUXT_PUBLIC_SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { user } = await read(db.auth.signInWithPassword({ email, password: STACKBOARD_DEMO_PASSWORD }), name)
  return { db, id: user.id, email }
}

const [maya, dara, sam, lena] = await Promise.all(['maya', 'dara', 'sam', 'lena'].map(signIn))
const { db } = maya
const rpc = (fn, args, client = db) => read(client.rpc(fn, args), fn)
const one = (table, row, client = db) => read(client.from(table).insert(row).select().single(), table)
async function enrich(workspace, project, tasks) {
  const review = tasks['Design onboarding experience']
  const recurring = tasks['Schedule weekly release review']
  const platform = tasks['Optimize dashboard API queries']
  const approvals = await rpc('get_task_approvals', { p_task: review })
  if (!approvals.length) {
    await rpc('request_approval', {
      p_task: review,
      p_approvers: [dara.id],
      p_note: 'Review the beta onboarding before release.',
    })
  }
  const reminders = await read(db.from('task_reminders').select('id').eq('task_id', recurring), 'current reminders')
  if (!reminders.length) {
    await rpc('set_task_reminder', {
      p_task: recurring,
      p_kind: 'at',
      p_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      p_timezone: 'Asia/Phnom_Penh',
      p_note: 'Review the beta rollout and confirm owners.',
    })
  }
  await rpc('set_member_capacity', { p_workspace: workspace, p_user: sam.id, p_weekly_hours: 28 })
  await rpc('set_member_capacity', { p_workspace: workspace, p_user: lena.id, p_weekly_hours: 32 })
  const reference = 'https://github.com/AmCheachamroeun-Portfolio/stack-board'
  const links = await read(
    db.from('development_links').select('id').eq('task_id', platform).eq('url', reference),
    'development reference',
  )
  if (!links.length) {
    await read(
      db.from('development_links').insert({
        project_id: project,
        task_id: platform,
        url: reference,
        title: 'Reference implementation — StackBoard source',
      }),
      'development reference',
    )
  }
}

const existing = await read(db.from('workspaces').select('id').eq('name', 'Studio North'), 'existing workspace')
if (existing.length) {
  const atlas = await read(
    db.from('projects').select('id').eq('workspace_id', existing[0].id).eq('key', 'ATLAS').maybeSingle(),
    'existing Atlas',
  )
  const marker =
    atlas &&
    (await read(
      db.from('project_notes').select('id').eq('project_id', atlas.id).eq('title', 'Release handoff').maybeSingle(),
      'existing demo marker',
    ))
  if (marker) {
    const projects = Object.fromEntries(
      (await read(db.from('projects').select('key,id').eq('workspace_id', existing[0].id), 'demo projects')).map(
        ({ key, id }) => [key, id],
      ),
    )
    const tasks = Object.fromEntries(
      (await read(db.from('tasks').select('title,id').eq('project_id', atlas.id), 'demo tasks')).map(
        ({ title, id }) => [title, id],
      ),
    )
    if (process.argv.includes('--enrich')) await enrich(existing[0].id, atlas.id, tasks)
    console.log(
      JSON.stringify({ workspace: existing[0].id, projects, task: tasks['Optimize dashboard API queries'] }, null, 2),
    )
    process.exit(0)
  }
  throw new Error('Studio North already exists and may be incomplete. Use a fresh disposable stack to replay.')
}

const workspace = await rpc('create_workspace', { p_name: 'Studio North', p_color: 'viridian' })
for (const [member, role] of [
  [dara, 'admin'],
  [sam, 'member'],
  [lena, 'member'],
]) {
  const invitation = await rpc('create_invitation', { p_workspace: workspace, p_email: member.email, p_role: role })
  await rpc('respond_to_invitation', { p_token: invitation.token, p_accept: true }, member.db)
}
const projects = [
  [
    'ATLAS',
    'Atlas — SaaS Platform',
    'viridian',
    'on_track',
    'Stage the self-serve workspace launch.',
    'Core onboarding is on schedule.',
  ],
  [
    'NOVA',
    'Nova — Mobile Application',
    'sky',
    'at_risk',
    'Build an accessible mobile onboarding flow.',
    'Device testing depends on navigation fixes.',
  ],
  [
    'HORIZON',
    'Horizon — Design System',
    'violet',
    'on_track',
    'Ship accessible product primitives and tokens.',
    'The component inventory is approved.',
  ],
  [
    'ORBIT',
    'Orbit — Internal Operations',
    'amber',
    'on_hold',
    'Improve the release and handoff process.',
    'Expanded scope is paused until launch.',
  ],
]
const atlasTasks = [
  ['Implement authentication flow', 'Done', 'high', 'feature', -11, -5, maya, 5, 10, 'Platform'],
  ['Document secure workspace onboarding', 'Done', 'medium', 'task', -9, -3, lena, 3, 5, 'Design'],
  ['Set up staging launch checklist', 'Done', 'low', 'task', -7, -2, dara, 2, 4, 'Release'],
  ['Optimize dashboard API queries', 'In Progress', 'high', 'improvement', -3, 3, maya, 8, 14, 'Platform'],
  ['Design onboarding experience', 'In Review', 'high', 'story', -4, 4, lena, 5, 12, 'Design'],
  ['Resolve Kanban synchronization issue', 'In Review', 'urgent', 'bug', -2, 2, dara, 5, 9, 'Platform'],
  ['Review accessibility compliance', 'To Do', 'high', 'task', 2, 8, sam, 5, 9, 'Design'],
  ['Schedule weekly release review', 'To Do', 'medium', 'task', 1, 6, maya, 2, 2, 'Release'],
  ['Prepare release documentation', 'To Do', 'medium', 'story', 4, 10, sam, 3, 6, 'Release'],
  ['Refactor notification service', 'Backlog', 'medium', 'improvement', 8, 16, dara, 8, 14, 'Platform'],
  ['Optimize database indexes', 'Backlog', 'low', 'improvement', 10, 20, maya, 5, 7, 'Platform'],
  ['Measure onboarding completion', 'Backlog', 'low', 'task', 12, 22, lena, 3, 8, 'Design'],
]
const secondary = {
  NOVA: ['Improve mobile navigation', 'Design offline onboarding', 'Review device test results'],
  HORIZON: ['Publish semantic color tokens', 'Review keyboard interactions', 'Document form patterns'],
  ORBIT: ['Audit release permissions', 'Prepare incident handoff', 'Review rollout checklist'],
}

const ids = {}
const tasks = {}
const columnsByProject = {}
let milestone, field
for (const [index, [key, name, color, health, description, health_note]] of projects.entries()) {
  const project = await rpc('create_project', {
    p_workspace: workspace,
    p_name: name,
    p_key: key,
    p_color: color,
    p_description: description,
    p_start_date: date(-15 + index * 3),
    p_due_date: date(18 + index * 6),
    p_sprints: key === 'ATLAS',
  })
  ids[key] = project
  await read(db.from('projects').update({ health, health_note }).eq('id', project), 'project health')
  const columns = Object.fromEntries(
    (await read(db.from('board_columns').select('id,name').eq('project_id', project), 'columns')).map(
      ({ name: column, id }) => [column, id],
    ),
  )
  columnsByProject[key] = columns
  const release = await one('milestones', {
    project_id: project,
    name: key === 'ATLAS' ? 'Private beta' : 'Readiness review',
    target_date: date(10 + index * 6),
    owner_id: index % 2 ? dara.id : maya.id,
    description: 'Review the linked deliverables and confirm the handoff owner.',
  })
  let active, completed
  const labels = {}
  if (key === 'ATLAS') {
    milestone = release
    await one('milestones', { project_id: project, name: 'Public launch', target_date: date(19), owner_id: maya.id })
    field = await one('custom_fields', { project_id: project, name: 'Release track', kind: 'text', show_on_card: true })
    for (const [label, tint] of [
      ['Platform', 'sky'],
      ['Design', 'violet'],
      ['Release', 'viridian'],
    ]) {
      labels[label] = (await one('labels', { project_id: project, name: label, color: tint })).id
    }
    completed = await one('sprints', {
      project_id: project,
      name: 'Sprint 01 · Foundations',
      goal: 'Secure workspace setup',
      start_date: date(-17),
      end_date: date(-5),
    })
    active = await one('sprints', {
      project_id: project,
      name: 'Sprint 02 · Private beta',
      goal: 'Ship and validate workspace onboarding',
      start_date: date(-4),
      end_date: date(9),
    })
    await one('sprints', {
      project_id: project,
      name: 'Sprint 03 · Launch',
      goal: 'Prepare release handoff',
      start_date: date(10),
      end_date: date(23),
    })
    await rpc('start_sprint', { p_sprint: completed.id })
  }
  const rows =
    key === 'ATLAS'
      ? atlasTasks
      : secondary[key].map((task, i) => [
          task,
          ['Done', 'In Progress', 'To Do'][i],
          ['medium', 'high', 'low'][i],
          ['task', 'feature', 'story'][i],
          i - 4,
          index * 2 + i * 3 + 1,
          [sam, lena, dara][i],
          3,
          7,
        ])
  for (const [i, [title, lane, priority, type, start, due, person, points, hours, label]] of rows.entries()) {
    if (i === 3 && completed) {
      await rpc('complete_sprint', { p_sprint: completed.id })
      await rpc('start_sprint', { p_sprint: active.id })
    }
    const task = await rpc('create_task', {
      p_project: project,
      p_title: title,
      p_column: columns[lane],
      p_priority: priority,
      p_type: type,
      p_due_date: date(due),
      p_milestone: i < 9 ? release.id : null,
      p_sprint: completed && i < 9 ? (i < 3 ? completed.id : active.id) : null,
      p_assignees: [person.id],
    })
    tasks[title] = task.id
    await read(
      db
        .from('tasks')
        .update({ start_date: date(start), estimate_hours: hours, story_points: points })
        .eq('id', task.id),
      'task estimates',
    )
    if (label)
      await read(
        db.from('task_labels').insert({ project_id: project, task_id: task.id, label_id: labels[label] }),
        'task label',
      )
    if (i < 6) {
      await read(
        person.db.from('time_entries').insert({
          project_id: project,
          task_id: task.id,
          work_date: date(-i % 4),
          duration_seconds: 4500 + 900 * i,
          description: 'Implementation and handoff review',
        }),
        'time entry',
      )
    }
  }
}

const project = ids.ATLAS
const task = tasks['Optimize dashboard API queries']
const description =
  'Reduce repeated reads in the workspace dashboard. Compare the project summary against a populated workspace and document the query plan before release.'
await read(
  db
    .from('tasks')
    .update({ description: doc(description), description_text: description })
    .eq('id', task),
  'task description',
)
await rpc('set_task_fields', { p_task: task, p_values: { [field.id]: 'Private beta' } })
for (const [position, content] of [
  'Trace the current dashboard reads',
  'Verify indexes with representative data',
  'Review the summary with the release team',
].entries()) {
  await read(
    db
      .from('checklist_items')
      .insert({ project_id: project, task_id: task, position, content, is_done: position === 0 }),
    'checklist',
  )
}
for (const [title, who] of [
  ['Capture a baseline query plan', maya],
  ['Review rollup and index changes', dara],
]) {
  await rpc('create_task', {
    p_project: project,
    p_title: title,
    p_column: columnsByProject.ATLAS['In Progress'],
    p_parent: task,
    p_assignees: [who.id],
    p_due_date: date(2),
    p_milestone: milestone.id,
  })
}
const epic = await rpc('create_task', {
  p_project: project,
  p_title: 'Workspace launch',
  p_type: 'epic',
  p_column: columnsByProject.ATLAS['In Progress'],
})
await read(db.from('tasks').update({ parent_task_id: epic.id }).eq('id', task), 'link epic')
for (const [title, kind] of [
  ['Review accessibility compliance', 'blocks'],
  ['Resolve Kanban synchronization issue', 'relates'],
]) {
  await rpc('set_task_relationship', { p_source: task, p_target: tasks[title], p_kind: kind, p_enabled: true })
}
for (const [person, text] of [
  [dara, 'The first pass looks good. Please include the query plan in the handoff.'],
  [maya, 'Agreed. I will validate against the full beta dataset before review.'],
]) {
  await read(
    person.db.from('comments').insert({
      project_id: project,
      task_id: task,
      body: doc(text),
      body_text: text,
    }),
    'comment',
  )
}
await rpc('configure_task_recurrence', {
  p_task: tasks['Schedule weekly release review'],
  p_frequency: 'weekly',
  p_interval: 1,
  p_weekdays: [],
  p_ends_on: null,
  p_max: 8,
  p_paused: false,
  p_skip_next: false,
  p_timezone: 'Asia/Phnom_Penh',
})
await rpc('save_project_goal', {
  p_project: project,
  p_id: null,
  p_version: null,
  p_title: 'Validate self-serve onboarding',
  p_description: 'Review the workspace creation flow and prepare a staffed beta handoff.',
  p_owner: maya.id,
  p_start: date(-7),
  p_target: date(10),
  p_status: 'active',
  p_mode: 'tasks',
  p_progress: 0,
  p_tasks: [task, tasks['Implement authentication flow']],
  p_milestones: [milestone.id],
})
await read(
  db.from('automation_rules').insert({
    project_id: project,
    name: 'Notify assignees when review starts',
    trigger_type: 'status_changed',
    trigger_config: { column: columnsByProject.ATLAS['In Review'] },
    actions: [{ type: 'notify', to: 'assignees', message: 'Ready for release review.' }],
    timezone: 'Asia/Phnom_Penh',
  }),
  'automation',
)
await rpc('save_project_as_template', {
  p_project: project,
  p_name: 'Product launch sprint',
  p_description: 'Milestones, labels and a repeatable release workflow.',
  p_include_tasks: false,
  p_include_descriptions: false,
})
await read(
  db.from('task_templates').insert({
    workspace_id: workspace,
    project_id: project,
    name: 'Launch readiness check',
    title: 'Review launch readiness',
    priority: 'medium',
    type: 'task',
  }),
  'task template',
)
for (const person of [maya, dara, sam, lena]) {
  await read(
    person.db.from('user_preferences').update({ last_workspace_id: workspace }).eq('user_id', person.id),
    'workspace preference',
  )
}
const note =
  'Beta timeline\nFreeze onboarding changes after the accessibility review. Confirm that the workspace owner and reviewer can finish the setup flow.\nRelease checklist\nStage the rollout, review dashboard queries, and document who owns each follow-up.\nDecision log\nKeep the first rollout limited to the product team while the mobile navigation work is in review.'
await read(
  db.from('project_notes').insert({ project_id: project, title: 'Release handoff', body: doc(note), body_text: note }),
  'project note',
)
console.log(JSON.stringify({ workspace, projects: ids, task }, null, 2))
