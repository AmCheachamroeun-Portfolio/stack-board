import { t } from '#shared/utils/i18n'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { Priority, TaskType } from '#shared/constants'
import type { BulkChanges } from '#shared/types/bulk'
import type { Database, Json } from '#shared/types/database.types'
import type { Board, TaskCard } from '#shared/types/models'
import { positionBefore } from '#shared/utils/ordering'
import type { BoardChange } from '#shared/utils/boardSync'
import { patchTasks, pendingWrites } from './board'
import { useBoardSync } from './sync'
import { queryKeys, writeKey } from '~/features/queryKeys'

type TaskPatch = Database['public']['Tables']['tasks']['Update']

/** Where this tab's own saves moved a task's content version, keyed by "task:version". */
const ownSaves = new Map<string, number>()

/** A draft started before our own save is still current: nobody else's work lies in between. */
function afterOwnSaves(taskId: string, version: number) {
  let current = version
  while (ownSaves.has(`${taskId}:${current}`)) current = ownSaves.get(`${taskId}:${current}`)!
  return current
}

export interface NewTask {
  title: string
  columnId?: string
  priority?: Priority
  type?: TaskType
  dueDate?: string
  sprintId?: string
  parentId?: string
  assignees?: string[]
  /** Null is a deliberate "no milestone", which matters when a template names one. */
  milestoneId?: string | null
  /** Starts the task from a template; the fields above override what the template says. */
  templateId?: string
}

export function useTaskMutations(projectId: Ref<string>) {
  const db = useDb()
  const userId = useUserId()
  const client = useQueryClient()
  const sync = useBoardSync(projectId)
  const { announce, announceChange } = useProjectChannel()
  const rereadFields = () => client.invalidateQueries({ queryKey: queryKeys.fields.of(projectId.value) })

  // Writes to one board run one after another, so rapid edits cannot overtake each other.
  const scope = { id: `board:${projectId.value}` }
  const key = () => writeKey(projectId.value)

  async function settle(change: BoardChange) {
    sync.queue(change)
    // Fetched once the last queued write finishes, never in the middle of a burst.
    await sync.flush(1)
  }

  /** Shows an edit at once. Returns the function that records whether the server accepted it. */
  async function optimistic(ids: string[], patch: (task: TaskCard) => TaskCard) {
    const project = projectId.value
    sync.touch()
    await client.cancelQueries({ queryKey: queryKeys.board.of(project) })
    const board = client.getQueryData<Board>(queryKeys.board.of(project))
    const finish = pendingWrites.begin(board?.tasks.filter((t) => ids.includes(t.id)) ?? [], patch)
    patchTasks(client, project, ids, patch)
    ids.forEach((id) =>
      client.setQueryData<TaskCard>(queryKeys.task.of(id), (detail) => detail && { ...detail, ...patch(detail) }),
    )
    return (saved: boolean) => {
      const shown = finish(saved)
      if (saved) return
      // Only this edit is undone: later ones and other people's changes stay.
      patchTasks(client, project, ids, (task) => shown.get(task.id) ?? task)
      ids.forEach((id) => {
        const card = shown.get(id)
        client.setQueryData<TaskCard>(queryKeys.task.of(id), (detail) => detail && card && { ...detail, ...card })
        void client.invalidateQueries({ queryKey: queryKeys.task.of(id) })
      })
    }
  }

  const create = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (v: NewTask) =>
      unwrap(
        v.templateId
          ? db.rpc('create_task_from_template', {
              p_template: v.templateId,
              p_project: projectId.value,
              p_title: v.title,
              p_column: v.columnId,
              p_priority: v.priority,
              p_type: v.type,
              p_due_date: v.dueDate,
              p_assignees: v.assignees,
              // Left out unless chosen, so the template decides, and an older database still accepts the call.
              p_set_milestone: v.milestoneId === undefined ? undefined : true,
              p_milestone: v.milestoneId ?? undefined,
            })
          : db.rpc('create_task', {
              p_project: projectId.value,
              p_title: v.title,
              p_column: v.columnId,
              p_priority: v.priority,
              p_type: v.type,
              p_due_date: v.dueDate,
              p_sprint: v.sprintId,
              p_parent: v.parentId,
              p_assignees: v.assignees,
              p_milestone: v.milestoneId ?? undefined,
            }),
      ),
    // A template can also add subtasks and labels, so the whole board is read again.
    onSuccess: (task, v) => announce(projectId.value, v.templateId ? undefined : [task.id]),
    onSettled: (task, _e, v) => settle(task && !v.templateId ? { ids: [task.id] } : { full: true }),
  })

  const update = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (v: { id: string; patch: TaskPatch }) =>
      affected(db.from('tasks').update(v.patch).eq('id', v.id).eq('project_id', projectId.value).select('id')),
    onMutate: async (v) => ({
      finish: await optimistic([v.id], (task) => ({ ...task, ...(v.patch as Partial<TaskCard>) })),
    }),
    onSettled: (_d, error, v, context) => {
      context?.finish(!error)
      return settle({ ids: [v.id] })
    },
  })

  /** Title and description carry a content version so concurrent edits are detected rather than overwritten. */
  const saveContent = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: async (v: {
      id: string
      version: number
      title?: string
      description?: Json | null
      text?: string
    }) => {
      // Resolved when the write runs, after any save queued ahead of it.
      const version = afterOwnSaves(v.id, v.version)
      const rows = await unwrap(
        db
          .from('tasks')
          .update({
            ...(v.title !== undefined && { title: v.title }),
            ...(v.description !== undefined && { description: v.description, description_text: v.text ?? '' }),
          })
          .eq('id', v.id)
          .eq('project_id', projectId.value)
          .eq('content_version', version)
          .select('content_version'),
      )
      if (!rows.length)
        throw Object.assign(
          new Error(t('Someone else changed this task while you were editing. Review their version, then save again.')),
          { code: 'P0001' },
        )
      const next = rows[0]!.content_version
      if (next > version) ownSaves.set(`${v.id}:${version}`, next)
      return next
    },
    onSettled: (_d, _e, v) => settle({ ids: [v.id] }),
  })

  const move = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (v: { id: string; columnId: string; beforeId: string | null }) =>
      unwrap(db.rpc('move_task', { p_task: v.id, p_column: v.columnId, p_before: v.beforeId ?? undefined })),
    onMutate: async (v) => {
      const board = client.getQueryData<Board>(queryKeys.board.of(projectId.value))
      const siblings = board?.tasks.filter((t) => t.column_id === v.columnId) ?? []
      const done = board?.columns.find((c) => c.id === v.columnId)?.category === 'completed'
      const position = positionBefore(siblings, v.id, v.beforeId)
      const now = new Date().toISOString()
      return {
        finish: await optimistic([v.id], (task) => ({
          ...task,
          column_id: v.columnId,
          position,
          completed_at: done ? (task.completed_at ?? now) : null,
        })),
      }
    },
    onSettled: (_d, error, v, context) => {
      context?.finish(!error)
      return settle({ ids: [v.id], column: v.columnId })
    },
  })

  const setLink = <K extends 'assignee_ids' | 'label_ids'>(field: K) =>
    useMutation({
      mutationKey: key(),
      scope,
      mutationFn: (v: { taskId: string; id: string; on: boolean }) => {
        if (field === 'assignee_ids') {
          return check(
            v.on
              ? db.from('task_assignees').insert({ task_id: v.taskId, project_id: projectId.value, user_id: v.id })
              : db.from('task_assignees').delete().eq('task_id', v.taskId).eq('user_id', v.id),
          )
        }
        return check(
          v.on
            ? db.from('task_labels').insert({ task_id: v.taskId, project_id: projectId.value, label_id: v.id })
            : db.from('task_labels').delete().eq('task_id', v.taskId).eq('label_id', v.id),
        )
      },
      onMutate: async (v) => ({
        finish: await optimistic([v.taskId], (task) => ({
          ...task,
          [field]: v.on ? [...new Set([...task[field], v.id])] : task[field].filter((x) => x !== v.id),
        })),
      }),
      onSuccess: (_d, v) => announce(projectId.value, [v.taskId]),
      onSettled: (_d, error, v, context) => {
        context?.finish(!error)
        return settle({ ids: [v.taskId] })
      },
    })

  const duplicate = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (id: string) => unwrap(db.rpc('duplicate_task', { p_task: id })),
    onSuccess: (task) => {
      announce(projectId.value, [task.id])
      // The copy carries its custom field values with it.
      void rereadFields()
    },
    onSettled: (task) => settle(task ? { ids: [task.id], column: task.column_id } : { full: true }),
  })

  const remove = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (id: string) => affected(db.from('tasks').delete().eq('id', id).select('id')),
    onSuccess: (_d, id) => {
      client.removeQueries({ queryKey: queryKeys.task.of(id) })
      // Delete events cannot be filtered per project, so peers are told over the private channel.
      announce(projectId.value)
    },
    // Anything the deleted task was blocking changes too.
    onSettled: () => settle({ full: true }),
  })

  /** All selected tasks change, or none does. Keep earlier actions available before the new SQL is applied. */
  const bulkEdit = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: async (v: { ids: string[]; changes: BulkChanges }) => {
      const { changes } = v
      const { error, data } = await db.rpc('bulk_edit_tasks', {
        p_ids: v.ids,
        p_changes: { ...changes, source_project: projectId.value },
      })
      if (!error) return data
      const previousActions = ['column', 'priority', 'assignees_add', 'milestone', 'sprint', 'archive']
      if (
        error.code !== 'PGRST202' ||
        !Object.keys(changes).every((key) => previousActions.includes(key)) ||
        (changes.assignees_add?.length ?? 0) > 1
      )
        throw error
      return unwrap(
        db.rpc('bulk_update_tasks', {
          p_ids: v.ids,
          p_column: changes.column,
          p_priority: changes.priority,
          p_archive: changes.archive,
          p_assignee: changes.assignees_add?.[0],
          p_set_sprint: changes.sprint !== undefined,
          p_sprint: changes.sprint ?? undefined,
          p_set_milestone: changes.milestone === undefined ? undefined : true,
          p_milestone: changes.milestone ?? undefined,
        }),
      )
    },
    onSuccess: (_d, v) => {
      if (v.changes.delete) v.ids.forEach((id) => client.removeQueries({ queryKey: queryKeys.task.of(id) }))
      else v.ids.forEach((id) => void client.invalidateQueries({ queryKey: queryKeys.task.of(id) }))
      announce(projectId.value)
      if (v.changes.fields || v.changes.delete) {
        announceChange(projectId.value, 'fields')
        void rereadFields()
      }
    },
    onSettled: () => settle({ full: true }),
  })

  const checklist = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: async (
      v: { taskId: string } & (
        | { add: string }
        | { id: string; remove: true }
        | { id: string; done: boolean }
        | { id: string; direction: -1 | 1 }
        | { allDone: boolean }
      ),
    ) => {
      if ('add' in v) return check(db.rpc('add_checklist_item', { p_task: v.taskId, p_content: v.add }))
      if ('allDone' in v)
        return check(
          db
            .from('checklist_items')
            .update({ is_done: v.allDone })
            .eq('task_id', v.taskId)
            .eq('project_id', projectId.value)
            .neq('is_done', v.allDone),
        )
      if ('direction' in v)
        return check(db.rpc('move_checklist_item', { p_task: v.taskId, p_item: v.id, p_direction: v.direction }))
      if ('remove' in v)
        return void (await affected(
          db
            .from('checklist_items')
            .delete()
            .eq('task_id', v.taskId)
            .eq('project_id', projectId.value)
            .eq('id', v.id)
            .select('id'),
        ))
      return void (await affected(
        db
          .from('checklist_items')
          .update({ is_done: v.done })
          .eq('task_id', v.taskId)
          .eq('project_id', projectId.value)
          .eq('id', v.id)
          .select('id'),
      ))
    },
    onSuccess: (_d, v) => announce(projectId.value, [v.taskId]),
    onSettled: (_d, _e, v) => settle({ ids: [v.taskId] }),
  })

  const copyChecklist = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (value: { taskId: string } & ({ sourceId: string } | { templateId: string })) =>
      unwrap(
        db.rpc('append_task_checklist', {
          p_task: value.taskId,
          p_source: 'sourceId' in value ? value.sourceId : undefined,
          p_template: 'templateId' in value ? value.templateId : undefined,
        }),
      ),
    onSuccess: (_count, value) => announce(projectId.value, [value.taskId]),
    onSettled: (_data, _error, value) => settle({ ids: [value.taskId] }),
  })

  const convertChecklistItem = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (value: { taskId: string; itemId: string }) =>
      unwrap(db.rpc('convert_checklist_item', { p_task: value.taskId, p_item: value.itemId })),
    onSuccess: (childId, value) => announce(projectId.value, [value.taskId, childId]),
    onSettled: (childId, _error, value) => settle({ ids: childId ? [value.taskId, childId] : [value.taskId] }),
  })

  const comment = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: async (v: {
      taskId: string
      body?: Json
      text?: string
      parentId?: string
      id?: string
      remove?: boolean
    }) => {
      if (v.remove) await affected(db.from('comments').delete().eq('id', v.id!).select('id'))
      else if (v.id)
        await affected(db.from('comments').update({ body: v.body!, body_text: v.text! }).eq('id', v.id).select('id'))
      // author_id is filled by the database default and verified by policy.
      else
        await check(
          db.from('comments').insert({
            task_id: v.taskId,
            project_id: projectId.value,
            body: v.body!,
            body_text: v.text!,
            parent_id: v.parentId,
          }),
        )
    },
    onSuccess: (_d, v) => announce(projectId.value, [v.taskId]),
    onSettled: (_d, _e, v) => settle({ ids: [v.taskId] }),
  })

  const repeat = useMutation({
    mutationKey: key(),
    scope,
    mutationFn: (value: Database['public']['Functions']['configure_task_recurrence']['Args']) =>
      unwrap(db.rpc('configure_task_recurrence', value)),
    onSuccess: (childId, value) => announce(projectId.value, childId ? [value.p_task, childId] : [value.p_task]),
    onSettled: (childId, _error, value) => settle({ ids: childId ? [value.p_task, childId] : [value.p_task] }),
  })

  return {
    userId,
    repeat,
    create,
    update,
    saveContent,
    move,
    assign: setLink('assignee_ids'),
    label: setLink('label_ids'),
    duplicate,
    remove,
    bulkEdit,
    checklist,
    copyChecklist,
    convertChecklistItem,
    comment,
  }
}
