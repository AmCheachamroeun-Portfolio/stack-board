<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import type { Sprint } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { useBoardCache } from '~/features/tasks/board'

const props = defineProps<{ sprint?: Sprint | null }>()
const open = defineModel<boolean>('open', { required: true })
const { projectId, board } = useProjectContext()
const db = useDb()
const { invalidate } = useBoardCache()
const { announce } = useProjectChannel()
const form = reactive({ name: '', goal: '', start: '', end: '' })
const error = ref('')
watch(open, (value) => {
  if (!value) return
  error.value = ''
  Object.assign(form, {
    name: props.sprint?.name ?? t('Sprint {number}', { number: board.value.sprints.length + 1 }),
    goal: props.sprint?.goal ?? '',
    start: props.sprint?.start_date ?? '',
    end: props.sprint?.end_date ?? '',
  })
})
const save = useMutation({
  mutationFn: async () => {
    const row = {
      name: form.name.trim(),
      goal: form.goal.trim(),
      start_date: form.start || null,
      end_date: form.end || null,
    }
    if (props.sprint) await affected(db.from('sprints').update(row).eq('id', props.sprint.id).select('id'))
    else await check(db.from('sprints').insert({ ...row, project_id: projectId.value }))
  },
  onSuccess: async () => {
    open.value = false
    announce(projectId.value)
    await invalidate(projectId.value)
  },
})
function submit() {
  if (!form.name.trim()) return void (error.value = t('Name the sprint'))
  if (form.start && form.end && form.end < form.start)
    return void (error.value = t('The end date is before the start date'))
  error.value = ''
  save.mutate()
}
</script>

<template>
  <UiDialog v-model:open="open" :title="sprint ? t('Edit sprint') : t('New sprint')">
    <form id="sprint-form" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id }" :label="t('Name')" :error="error"
        ><UiInput :id="id" v-model="form.name" maxlength="60"
      /></UiField>
      <UiField v-slot="{ id }" :label="t('Goal')"
        ><UiTextarea :id="id" v-model="form.goal" rows="2" maxlength="500"
      /></UiField>
      <div class="grid grid-cols-2 gap-3">
        <UiField v-slot="{ id }" :label="t('Start')"><UiInput :id="id" v-model="form.start" type="date" /></UiField>
        <UiField v-slot="{ id }" :label="t('End')"><UiInput :id="id" v-model="form.end" type="date" /></UiField>
      </div>
    </form>
    <template #footer
      ><UiButton variant="ghost" @click="open = false">{{ t('Cancel') }}</UiButton
      ><UiButton type="submit" form="sprint-form" variant="primary" :loading="save.isPending.value"
        >{{ t('Save') }}</UiButton
      ></template
    >
  </UiDialog>
</template>
