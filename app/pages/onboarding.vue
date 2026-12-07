<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { t } from '#shared/utils/i18n'
import { suggestProjectKey } from '#shared/utils/tasks'
import { useWorkspace, useSwitchWorkspace } from '~/features/workspaces/queries'

definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Set up your workspace') })
const db = useDb()
const client = useQueryClient()
const userId = useUserId()
const { context } = useWorkspace()
const switchWorkspace = useSwitchWorkspace()
const personal = computed(() => context.data.value?.workspaces.find((w) => w.is_personal && w.role === 'owner'))

const form = reactive({ fullName: '', workspace: '', project: '', sprints: false })
const errors = reactive({ fullName: '', workspace: '', project: '' })
watch(
  () => context.data.value,
  (value) => {
    if (!value) return
    if (value.profile.onboarded_at) return void navigateTo('/', { replace: true })
    form.fullName ||= value.profile.full_name
    form.workspace ||= personal.value?.name ?? ''
  },
  { immediate: true },
)

const finish = useMutation({
  mutationFn: async (skip: boolean) => {
    let projectId: string | null = null
    if (!skip) {
      await affected(
        db.from('profiles').update({ full_name: form.fullName.trim() }).eq('id', userId.value!).select('id'),
      )
      if (personal.value && form.workspace.trim() !== personal.value.name)
        await affected(
          db.from('workspaces').update({ name: form.workspace.trim() }).eq('id', personal.value.id).select('id'),
        )
      const name = form.project.trim()
      if (name && personal.value) {
        const key = suggestProjectKey(name) || 'TASK'
        projectId = await unwrap(
          db.rpc('create_project', {
            p_workspace: personal.value.id,
            p_name: name,
            p_key: key,
            p_sprints: form.sprints,
          }),
        )
      }
    }
    await affected(
      db.from('profiles').update({ onboarded_at: new Date().toISOString() }).eq('id', userId.value!).select('id'),
    )
    return projectId
  },
  onSuccess: async (projectId) => {
    // Only jump to the personal workspace for a project created here: someone who arrived through an invitation
    // should stay in the workspace they just joined.
    if (personal.value && projectId) await switchWorkspace(personal.value.id)
    await client.invalidateQueries()
    await navigateTo(projectId ? `/p/${projectId}/board` : '/', { replace: true })
  },
})
function submit() {
  errors.fullName = form.fullName.trim() ? '' : t('Enter your name')
  errors.workspace = form.workspace.trim() ? '' : t('Name your workspace')
  if (!errors.fullName && !errors.workspace) finish.mutate(false)
}
</script>

<template>
  <AccountRecovery
    v-if="context.error.value && !context.data.value"
    :error="context.error.value"
    :retrying="context.isFetching.value"
    @retry="context.refetch()"
  />
  <UiSkeleton v-else-if="!context.data.value" class="h-64" />
  <form v-else class="flex flex-col gap-3" novalidate @submit.prevent="submit">
    <div class="mb-1 text-center">
      <h1 class="text-base font-semibold">{{ t('Set up StackBoard') }}</h1>
      <p class="mt-0.5 text-xs text-muted">
        {{ t('Your personal workspace is ready. Name it and, if you like, add a first project.') }}
      </p>
    </div>
    <UiField v-slot="{ id, invalid }" :label="t('Your name')" :error="errors.fullName"
      ><UiInput :id="id" v-model="form.fullName" autocomplete="name" maxlength="80" :aria-invalid="invalid"
    /></UiField>
    <UiField v-slot="{ id, invalid }" :label="t('Workspace name')" :error="errors.workspace"
      ><UiInput :id="id" v-model="form.workspace" maxlength="60" :aria-invalid="invalid"
    /></UiField>
    <UiField
      v-slot="{ id }"
      :label="t('First project (optional)')"
      :hint="t('Starts with Backlog, To Do, In Progress, In Review and Done.')"
      ><UiInput :id="id" v-model="form.project" maxlength="80" :placeholder="t('e.g. Website refresh')"
    /></UiField>
    <label v-if="form.project.trim()" class="flex items-center gap-2"
      ><UiSwitch v-model="form.sprints" :label="t('Use sprints in this project')" /><span>{{
        t('Use sprints')
      }}</span></label
    >
    <UiButton type="submit" variant="primary" size="lg" :loading="finish.isPending.value">{{ t('Continue') }}</UiButton>
    <UiButton variant="ghost" :disabled="finish.isPending.value" @click="finish.mutate(true)">{{
      t('Skip for now')
    }}</UiButton>
  </form>
</template>
