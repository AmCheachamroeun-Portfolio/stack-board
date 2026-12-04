<script setup lang="ts">
import { Check, ChevronRight } from '@lucide/vue'
import {
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from 'reka-ui'
import { t } from '#shared/utils/i18n'
import type { MenuItem } from '~/utils/menu'

/** One menu definition renders as either a dropdown or a context menu. */
const props = defineProps<{ items: MenuItem[]; context?: boolean; keepOpen?: boolean }>()
const parts = computed(() =>
  props.context
    ? {
        Item: ContextMenuItem,
        Sub: ContextMenuSub,
        Trigger: ContextMenuSubTrigger,
        Portal: ContextMenuPortal,
        Content: ContextMenuSubContent,
      }
    : {
        Item: DropdownMenuItem,
        Sub: DropdownMenuSub,
        Trigger: DropdownMenuSubTrigger,
        Portal: DropdownMenuPortal,
        Content: DropdownMenuSubContent,
      },
)
const row =
  'flex min-h-7 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 outline-none select-none data-[highlighted]:bg-active data-[disabled]:pointer-events-none data-[disabled]:opacity-45 [&_svg]:size-3.5'

function select(event: Event, item: MenuItem) {
  if (props.keepOpen && item.checked !== undefined) event.preventDefault()
  item.onSelect?.()
}
</script>

<template>
  <template v-for="(item, index) in items" :key="index">
    <div v-if="item.separator" role="separator" class="mx-1 my-1 h-px bg-border" />
    <div v-else-if="item.heading" class="px-2 pt-1.5 pb-0.5 text-[0.6875rem] font-medium text-subtle">
      {{ item.label }}
    </div>
    <component :is="parts.Sub" v-else-if="item.children">
      <component :is="parts.Trigger" :class="row" :disabled="item.disabled">
        <component :is="item.icon" v-if="item.icon" class="text-muted" />
        <span class="flex-1">{{ item.label }}</span>
        <ChevronRight class="text-subtle" />
      </component>
      <component :is="parts.Portal">
        <component
          :is="parts.Content"
          class="anim-pop glass-float z-(--z-popover) max-h-72 min-w-40 overflow-y-auto rounded-lg p-1 text-[0.8125rem]"
          :side-offset="4"
        >
          <MenuEntries :items="item.children" :context="context" :keep-open="keepOpen" />
        </component>
      </component>
    </component>
    <component
      :is="parts.Item"
      v-else
      :class="[row, item.danger && 'text-destructive']"
      :disabled="item.disabled"
      @select="select($event, item)"
    >
      <span v-if="item.color" class="size-2.5 rounded-full" :style="{ background: colorVar(item.color) }" />
      <component :is="item.icon" v-else-if="item.icon" :class="item.danger ? '' : 'text-muted'" />
      <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
      <kbd v-if="item.hint" class="font-sans text-[0.6875rem] text-subtle">{{ item.hint }}</kbd>
      <Check v-if="item.checked" class="text-primary" :aria-label="t('Selected')" />
    </component>
  </template>
</template>
