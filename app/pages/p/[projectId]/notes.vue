<script setup lang="ts">
import { FileText, Plus } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import type { Json } from '#shared/types/database.types'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'

const { projectId, board } = useProjectContext()
const route = useRoute()
const db = useDb()
const client = useQueryClient()
const { confirm } = useConfirm()
const { dateStyle, timeFormat } = usePrefs()
const search = ref('')
const term = refDebounced(computed(() => search.value.trim()), 220)
const pageSize = 25
const page = ref(0)
watch(term, () => { page.value = 0 })

const notes = useQuery({
  queryKey: queryKeys.projectNotes.of(projectId, term, page),
  queryFn: () => {
    const request = db.from('project_notes')
      .select('id, title, updated_at')
      .eq('project_id', projectId.value)
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page.value * pageSize, (page.value + 1) * pageSize)
    return unwrap(term.value ? request.textSearch('search_document', term.value, { config: 'simple', type: 'plain' }) : request)
  },
  retry: (count, error) => !isMissingFeature(error) && count < 2,
})
const items = computed(() => notes.data.value?.slice(0, pageSize) ?? [])
const id = computed(() => typeof route.query.note === 'string' ? route.query.note : null)
const note = useQuery({
  queryKey: queryKeys.projectNote.of(projectId, id),
  enabled: () => !!id.value,
  queryFn: () => unwrap(db.from('project_notes')
    .select('id, title, body, body_text, updated_at, revision, author:profiles(full_name)')
    .eq('id', id.value!)
    .eq('project_id', projectId.value)
    .single()),
  retry: (count, error) => !isMissingFeature(error) && (error as { code?: string }).code !== 'PGRST116' && count < 2,
})

type Draft = { id: string | null; title: string; body: Json | null; body_text: string; revision: number | null }
const draft = ref<Draft | null>(null)
const error = ref('')
const routeAfterSave = ref(false)
function begin() {
  if (notes.isError.value || !board.value.can_edit) return
  draft.value = { id: null, title: '', body: null, body_text: '', revision: null }
  error.value = ''
}
function edit() {
  if (!note.data.value || !board.value.can_edit) return
  draft.value = { ...note.data.value }
  error.value = ''
}

const save = useMutation({
  meta: { silent: true },
  mutationFn: async (value: Draft) => {
    const fields = { title: value.title, body: value.body, body_text: value.body_text }
    if (!value.id) {
      return unwrap(db.from('project_notes').insert({ project_id: projectId.value, ...fields }).select('id').single())
    }
    const rows = await unwrap(db.from('project_notes')
      .update(fields)
      .eq('project_id', projectId.value)
      .eq('id', value.id)
      .eq('revision', value.revision!)
      .select('id'))
    if (!rows.length) throw Object.assign(new Error('The note changed or is no longer editable. Your draft is still here.'), { code: 'P0001' })
    return rows[0]!
  },
})

async function submit() {
  const current = draft.value
  if (!current || !board.value.can_edit || save.isPending.value) return
  const title = current.title.trim()
  if (!title) return void (error.value = t('Enter a title.'))
  error.value = ''
  try {
    const saved = await save.mutateAsync({ ...current, title })
    draft.value = null
    void client.invalidateQueries({ queryKey: queryKeys.projectNotes.project(projectId.value) })
    void client.invalidateQueries({ queryKey: queryKeys.search.all })
    void client.invalidateQueries({ queryKey: queryKeys.projectNote.of(projectId.value, saved.id) })
    routeAfterSave.value = true
    try {
      await navigateTo({ query: { ...route.query, note: saved.id } }, { replace: true })
    } finally {
      routeAfterSave.value = false
    }
  } catch (cause) {
    error.value = toMessage(cause)
  }
}

function mayLeave() {
  if (routeAfterSave.value || !draft.value) return true
  if (save.isPending.value) return false
  return confirm({ title: t('Discard unsaved changes?'), confirmLabel: t('Discard'), destructive: true })
}

onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(async (to, from) => {
  if (to.query.note === from.query.note) return true
  if (!await mayLeave()) return false
  draft.value = null
  return true
})
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-5">
    <div class="mx-auto max-w-5xl">
      <header class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-semibold">{{ t('Project notes') }}</h2>
        <UiButton v-if="board.can_edit" size="sm" :disabled="!!draft || notes.isError.value" @click="begin">
          <Plus />{{ t('New note') }}
        </UiButton>
      </header>
      <div class="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section class="min-w-0 rounded-xl bg-surface p-3 shadow-card" :aria-label="t('Project notes')">
          <UiInput
            v-model="search" type="search" maxlength="120"
            :aria-label="t('Search project notes')" :placeholder="t('Search project notes')"
          />
          <ErrorState v-if="notes.isError.value" :error="notes.error.value" @retry="notes.refetch()" />
          <UiSkeleton v-else-if="notes.isPending.value" class="mt-2 h-16" />
          <p v-else-if="!items.length" class="mt-2 text-xs text-muted">{{ t('No matching notes.') }}</p>
          <ul v-else class="mt-2 divide-y">
            <li v-for="item in items" :key="item.id">
              <NuxtLink
                :to="{ query: { ...route.query, note: item.id } }"
                class="block break-words rounded px-2 py-2 text-sm hover:bg-hover"
                :aria-current="id === item.id ? 'true' : undefined"
                :class="id === item.id && 'bg-hover font-semibold'"
              >{{ item.title }}</NuxtLink>
            </li>
          </ul>
          <div v-if="page || (notes.data.value?.length ?? 0) > pageSize" class="mt-2 flex justify-between gap-2">
            <UiButton size="sm" variant="ghost" :disabled="!page" @click="page--">{{ t('Previous page') }}</UiButton>
            <UiButton size="sm" variant="ghost" :disabled="(notes.data.value?.length ?? 0) <= pageSize" @click="page++">
              {{ t('Next page') }}
            </UiButton>
          </div>
        </section>
        <section class="min-w-0 rounded-xl bg-surface p-4 shadow-card" :aria-label="t('Note')">
          <form v-if="draft" class="space-y-3" @submit.prevent="submit">
            <UiField v-slot="{ id: inputId }" :label="t('Title')">
              <UiInput :id="inputId" v-model="draft.title" :disabled="save.isPending.value" maxlength="160" required />
            </UiField>
            <LazyRichEditor
              :content="draft.body"
              :editable="board.can_edit && !save.isPending.value"
              :label="t('Note')"
              @change="draft && Object.assign(draft, { body: $event.empty ? null : $event.json, body_text: $event.text })"
              @submit="submit"
            />
            <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
            <div class="flex flex-wrap gap-2">
              <UiButton type="submit" variant="primary" :disabled="!board.can_edit" :loading="save.isPending.value">{{ t('Save') }}</UiButton>
              <UiButton variant="ghost" :disabled="save.isPending.value" @click="draft = null">{{ t('Cancel') }}</UiButton>
            </div>
          </form>
          <EmptyState v-else-if="!id" :icon="FileText" :title="t('Select a note')" />
          <ErrorState v-else-if="note.isError.value" :error="note.error.value" @retry="note.refetch()" />
          <UiSkeleton v-else-if="!note.data.value" class="h-24" />
          <template v-else>
            <div class="mb-2 flex items-start justify-between gap-2">
              <h3 class="min-w-0 break-words font-semibold">{{ note.data.value.title }}</h3>
              <UiButton v-if="board.can_edit" size="sm" variant="ghost" @click="edit">{{ t('Edit') }}</UiButton>
            </div>
            <p class="mb-3 text-xs text-muted">
              {{ note.data.value.author?.full_name ?? t('Author unavailable') }}
              · {{ t('Updated {date}', { date: formatDateTime(note.data.value.updated_at, dateStyle, timeFormat) }) }}
            </p>
            <LazyRichEditor
              v-if="note.data.value.body"
              :key="`${note.data.value.id}:${note.data.value.revision}`"
              :content="note.data.value.body"
              :label="t('Note')"
              :editable="false"
            />
          </template>
        </section>
      </div>
    </div>
  </div>
</template>
