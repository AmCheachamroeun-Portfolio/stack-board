<script setup lang="ts">
import { ArrowDown, ArrowUp } from '@lucide/vue'
import {
  defaultDashboard,
  moveWidget,
  WIDGETS,
  type DashboardColumn,
  type WidgetPlacement,
} from '#shared/utils/dashboard'
import { t } from '#shared/utils/i18n'

/** Which widgets appear on the home page, in which column and in what order. Saved to the account. */
const props = defineProps<{ layout: WidgetPlacement[]; saving: boolean }>()
const emit = defineEmits<{ save: [layout: WidgetPlacement[]]; close: [] }>()
const draft = ref(props.layout.map((w) => ({ ...w })))
const columns: [DashboardColumn, string][] = [
  ['main', t('Main column')],
  ['side', t('Side column')],
]
const inColumn = (column: DashboardColumn) => draft.value.filter((w) => w.column === column)
</script>

<template>
  <UiDialog
    :open="true"
    :title="t('Customize home')"
    :description="t('On narrow screens the side column follows the main one.')"
    @update:open="emit('close')"
  >
    <div class="flex flex-col gap-4">
      <section v-for="[column, label] in columns" :key="column">
        <h3 class="mb-1 text-xs font-semibold text-muted">{{ t(label) }}</h3>
        <p v-if="!inColumn(column).length" class="text-xs text-subtle">{{ t('Nothing here.') }}</p>
        <ul class="divide-y">
          <li v-for="(widget, index) in inColumn(column)" :key="widget.id" class="flex items-center gap-2 py-1.5">
            <UiSwitch
              :model-value="!widget.hidden"
              :label="t('Show {name}', { name: t(WIDGETS[widget.id].label) })"
              @update:model-value="widget.hidden = $event !== true"
            />
            <span class="min-w-0 flex-1" :class="widget.hidden && 'text-subtle'">{{
              t(WIDGETS[widget.id].label)
            }}</span>
            <UiSelect
              v-model="widget.column"
              class="w-28 shrink-0 max-sm:w-24"
              :aria-label="t('Column of {name}', { name: t(WIDGETS[widget.id].label) })"
            >
              <option v-for="[value, text] in columns" :key="value" :value="value">{{ t(text) }}</option>
            </UiSelect>
            <UiButton
              variant="ghost"
              size="icon-sm"
              :disabled="index === 0"
              :aria-label="t('Move {name} up', { name: t(WIDGETS[widget.id].label) })"
              @click="draft = moveWidget(draft, widget.id, -1)"
              ><ArrowUp
            /></UiButton>
            <UiButton
              variant="ghost"
              size="icon-sm"
              :disabled="index === inColumn(column).length - 1"
              :aria-label="t('Move {name} down', { name: t(WIDGETS[widget.id].label) })"
              @click="draft = moveWidget(draft, widget.id, 1)"
              ><ArrowDown
            /></UiButton>
          </li>
        </ul>
      </section>
    </div>
    <template #footer>
      <UiButton variant="ghost" class="mr-auto" @click="draft = defaultDashboard()">{{ t('Reset') }}</UiButton>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton variant="primary" :loading="saving" @click="emit('save', draft)">{{ t('Save') }}</UiButton>
    </template>
  </UiDialog>
</template>
