<script setup lang="ts">
import { fieldErrors, milestoneSchema } from '#shared/schemas'
import type { Milestone } from '#shared/types/models'
import { useMilestoneActions } from '~/features/projects/milestones'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ milestone: Milestone | null }>()
const emit = defineEmits<{ close: [] }>()
const { projectId, board } = useProjectContext()
const actions = useMilestoneActions(projectId)

// The dialog is mounted per milestone, so its starting values are read once.
const source = props.milestone
const form = reactive({
  name: source?.name ?? '',
  description: source?.description ?? '',
  targetDate: source?.target_date ?? '',
  ownerId: source?.owner_id ?? '',
})
const outsider = computed(() => !!form.ownerId && !board.value.members.some((m) => m.user_id === form.ownerId))

const errors = ref<Record<string, string>>({})
const saving = computed(() => actions.create.isPending.value || actions.update.isPending.value)
async function submit() {
  const parsed = milestoneSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  const v = parsed.data
  const fields = { name: v.name, description: v.description, target_date: v.targetDate, owner_id: v.ownerId }
  try {
    if (source) await actions.update.mutateAsync({ id: source.id, patch: fields })
    else await actions.create.mutateAsync(fields)
    emit('close')
  } catch {
    // The toast explains; the dialog keeps what was typed.
  }
}
</script>

<template>
  <UiDialog :open="true" :title="source ? 'Edit milestone' : 'New milestone'" @update:open="emit('close')">
    <form id="milestone-form" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id, invalid }" label="Name" :error="errors.name"
        ><UiInput :id="id" v-model="form.name" autofocus maxlength="80" :aria-invalid="invalid"
      /></UiField>
      <UiField v-slot="{ id, invalid }" label="Description" :error="errors.description"
        ><UiTextarea :id="id" v-model="form.description" maxlength="2000" :aria-invalid="invalid"
      /></UiField>
      <div class="grid gap-3 sm:grid-cols-2">
        <UiField v-slot="{ id }" label="Target date" hint="Optional"
          ><UiInput :id="id" v-model="form.targetDate" type="date"
        /></UiField>
        <UiField v-slot="{ id }" label="Responsible" hint="Optional"
          ><UiSelect :id="id" v-model="form.ownerId"
            ><option value="">Nobody</option>
            <option v-if="outsider" :value="form.ownerId">Someone without access</option>
            <option v-for="m in board.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option></UiSelect
          ></UiField
        >
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">Cancel</UiButton>
      <UiButton type="submit" form="milestone-form" variant="primary" :loading="saving">{{
        source ? 'Save milestone' : 'Create milestone'
      }}</UiButton>
    </template>
  </UiDialog>
</template>
