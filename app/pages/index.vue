<script setup lang="ts">
import { LayoutDashboard } from '@lucide/vue'
import { format } from 'date-fns'
import { readDashboard, type DashboardColumn, type WidgetPlacement } from '#shared/utils/dashboard'
import { t } from '#shared/utils/i18n'
import { useHome } from '~/features/home/queries'

useHead({ title: () => t('Home') })
const home = useHome()
const data = computed(() => home.data.value)
const { prefs } = usePrefs()
const savePrefs = useSavePrefs()
// Absent until the database has the dashboard migration, and then there is nowhere to save a layout.
const customizable = computed(() => prefs.value?.dashboard !== undefined)
const layout = computed(() => readDashboard(prefs.value?.dashboard))
const shown = (column: DashboardColumn) => layout.value.filter((w) => w.column === column && !w.hidden)
const columns = computed(() => (['main', 'side'] as const).filter((c) => shown(c).length))
const today = computed(() => format(new Date(), 'EEEE, d MMMM'))

const customizing = ref(false)
async function save(next: WidgetPlacement[]) {
  try {
    await savePrefs.mutateAsync({ dashboard: { widgets: next } })
    customizing.value = false
  } catch {
    // The toast explains; the dialog keeps the choices.
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader
      ><h1 class="font-semibold">{{ t('Home') }}</h1>
      <span class="text-xs text-subtle">{{ today }}</span>
      <template v-if="customizable" #actions>
        <UiButton variant="ghost" size="sm" @click="customizing = true"
          ><LayoutDashboard /><span class="max-sm:sr-only">{{ t('Customize') }}</span></UiButton
        >
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <ErrorState v-if="home.error.value && !data" :error="home.error.value" @retry="home.refetch()" />
      <div
        v-else-if="!data"
        class="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[1fr_20rem]"
        role="status"
        :aria-label="t('Loading')"
      >
        <UiSkeleton class="h-80" /><UiSkeleton class="h-80" />
      </div>
      <EmptyState
        v-else-if="!columns.length"
        :icon="LayoutDashboard"
        :title="t('Every widget is hidden')"
        :description="t('Choose what you want to see here.')"
      >
        <UiButton variant="primary" @click="customizing = true">{{ t('Customize') }}</UiButton>
      </EmptyState>
      <div
        v-else
        class="mx-auto grid max-w-6xl items-start gap-4"
        :class="columns.length === 2 && 'lg:grid-cols-[minmax(0,1fr)_20rem]'"
      >
        <div v-for="column in columns" :key="column" class="flex min-w-0 flex-col gap-4">
          <template v-for="widget in shown(column)" :key="widget.id">
            <WidgetAssigned v-if="widget.id === 'assigned'" :tasks="data.tasks" />
            <WidgetDue v-else-if="widget.id === 'deadlines'" :tasks="data.tasks" kind="deadlines" />
            <WidgetDue v-else-if="widget.id === 'overdue'" :tasks="data.tasks" kind="overdue" />
            <WidgetRecentProjects v-else-if="widget.id === 'recent_projects'" :projects="data.recent_projects" />
            <WidgetRecentTasks v-else-if="widget.id === 'recent_tasks'" />
            <WidgetActivity v-else-if="widget.id === 'activity'" :activity="data.activity" />
            <WidgetProgress v-else-if="widget.id === 'progress'" />
            <WidgetTime v-else-if="widget.id === 'time'" />
            <WidgetWorkload v-else-if="widget.id === 'workload'" />
          </template>
        </div>
      </div>
    </div>
    <DashboardCustomize
      v-if="customizing"
      :layout="layout"
      :saving="savePrefs.isPending.value"
      @save="save"
      @close="customizing = false"
    />
  </div>
</template>
