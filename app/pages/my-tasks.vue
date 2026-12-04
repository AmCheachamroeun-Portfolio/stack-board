<script setup lang="ts">
import { ChevronDown, SquareCheckBig } from '@lucide/vue'
import type { DueState } from '#shared/utils/dates'
import { groupByDue } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { useMyTasks } from '~/features/home/queries'

useHead({ title: () => t('My Tasks') })
const query = useMyTasks()
const search = ref('')
const matching = computed(() =>
  (query.data.value ?? []).filter((t) => t.title.toLowerCase().includes(search.value.trim().toLowerCase())),
)
const groups = computed(() => groupByDue(matching.value).filter((g) => g.tasks.length))
const closed = ref<DueState[]>(['completed'])
const toggle = (state: DueState) => {
  closed.value = closed.value.includes(state) ? closed.value.filter((s) => s !== state) : [...closed.value, state]
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('My Tasks') }}</h1>
      <template #actions
        ><UiInput
          v-model="search"
          type="search"
          class="h-7 w-44 text-xs"
          :placeholder="t('Filter by title')"
          :aria-label="t('Filter my tasks by title')"
      /></template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
      <div
        v-else-if="!query.data.value"
        class="mx-auto flex max-w-5xl flex-col gap-2"
        role="status"
        :aria-label="t('Loading')"
      >
        <UiSkeleton v-for="n in 6" :key="n" class="h-9" />
      </div>
      <div v-else-if="!groups.length" class="mx-auto max-w-5xl rounded-xl bg-surface shadow-card">
        <EmptyState
          :icon="SquareCheckBig"
          :title="search ? t('No matching tasks') : t('No tasks assigned to you')"
          :description="
            search
              ? t('Try a different title.')
              : t('When someone assigns you work in this workspace it appears here, grouped by deadline.')
          "
        />
      </div>
      <div v-else class="mx-auto flex max-w-5xl flex-col gap-4">
        <section v-for="group in groups" :key="group.state" :aria-label="group.label">
          <h2>
            <button
              type="button"
              class="mb-1 flex items-center gap-1.5 px-1 font-semibold"
              :class="group.state === 'overdue' && 'text-destructive'"
              :aria-expanded="!closed.includes(group.state)"
              @click="toggle(group.state)"
            >
              <ChevronDown
                class="size-3.5 transition-transform"
                :class="closed.includes(group.state) && '-rotate-90'"
              />{{ group.label }}<span class="font-normal text-subtle tabular-nums">{{ group.tasks.length }}</span>
              <span v-if="group.state === 'completed'" class="text-[0.6875rem] font-normal text-subtle"
                >{{ t('last 30 days') }}</span
              >
            </button>
          </h2>
          <ul v-if="!closed.includes(group.state)" class="overflow-hidden rounded-xl bg-surface shadow-card">
            <SummaryRow v-for="task in group.tasks" :key="task.id" :task="task" />
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
